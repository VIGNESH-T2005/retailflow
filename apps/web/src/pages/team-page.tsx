import type {
  AddMemberRequest,
  AssignableRoleKey,
  Membership,
  Role,
  RoleKey,
} from '@retailflow/contracts';
import {
  CheckCircle2,
  KeyRound,
  LoaderCircle,
  Search,
  ShieldCheck,
  Trash2,
  TriangleAlert,
  UserCog,
  UserPlus,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Modal } from '@/components/ui/modal';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { useSession } from '@/features/auth/use-session';
import {
  assignableRoles,
  canManageMember,
  filterMembers,
  membershipInitials,
  roleBadgeVariant,
  roleDescriptions,
  roleLabels,
  roleOrder,
  roleWithArticle,
} from '@/features/team/helpers';
import {
  useAddMember,
  useRemoveMember,
  useTeamMembers,
  useTeamRoles,
  useUpdateMemberRole,
} from '@/features/team/use-team-queries';
import { formatDate, getErrorMessage } from '@/lib/format';

const selectClassName =
  'h-9 rounded-lg border border-input bg-background px-2.5 text-sm shadow-xs outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50';

const membershipStatusLabels: Record<Membership['status'], string> = {
  ACTIVE: 'Active',
  INVITED: 'Invited',
  SUSPENDED: 'Suspended',
};

function MembershipStatusBadge({ status }: { status: Membership['status'] }) {
  const variant = status === 'ACTIVE' ? 'success' : status === 'INVITED' ? 'warning' : 'muted';
  return <Badge variant={variant}>{membershipStatusLabels[status]}</Badge>;
}

function RolePicker({
  member,
  actorRole,
  actorUserId,
  canManage,
  pending,
  onChange,
}: {
  member: Membership;
  actorRole: RoleKey;
  actorUserId: string;
  canManage: boolean;
  pending: boolean;
  onChange: (roleKey: AssignableRoleKey) => void;
}) {
  const options = assignableRoles(actorRole);
  const editable = canManage && canManageMember({ actorUserId, actorRole, member });

  if (!editable || options.length === 0) {
    return <Badge variant={roleBadgeVariant(member.roleKey)}>{roleLabels[member.roleKey]}</Badge>;
  }

  return (
    <select
      className={selectClassName}
      value={member.roleKey}
      aria-label={`Role for ${member.user.displayName}`}
      disabled={pending}
      onChange={(event) => onChange(event.target.value as AssignableRoleKey)}
    >
      {options.map((roleKey) => (
        <option key={roleKey} value={roleKey}>
          {roleLabels[roleKey]}
        </option>
      ))}
    </select>
  );
}

function AddMemberDialog({
  organizationId,
  actorRole,
  roles,
  onClose,
  onAdded,
}: {
  organizationId: string;
  actorRole: RoleKey;
  roles: Role[];
  onClose: () => void;
  onAdded: (membership: Membership) => void;
}) {
  const options = assignableRoles(actorRole);
  const [email, setEmail] = useState('');
  const [roleKey, setRoleKey] = useState<AssignableRoleKey>(options[0] ?? 'cashier');
  const [error, setError] = useState<string | null>(null);
  const mutation = useAddMember(organizationId);
  const roleDetails = new Map(roles.map((role) => [role.key, role]));

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      setError('Enter the email address of an existing RetailFlow account.');
      return;
    }

    setError(null);
    const input: AddMemberRequest = { email: trimmedEmail, roleKey };
    mutation.mutate(input, {
      onSuccess: (membership) => onAdded(membership),
      onError: (submitError) => setError(getErrorMessage(submitError)),
    });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Add a team member"
      description="The person must already have a RetailFlow account with this email address."
      closeDisabled={mutation.isPending}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="add-member-form" disabled={mutation.isPending}>
            {mutation.isPending ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <UserPlus aria-hidden="true" />
            )}
            Add member
          </Button>
        </div>
      }
    >
      <form id="add-member-form" className="space-y-4" onSubmit={handleSubmit} noValidate>
        {error ? (
          <p
            role="alert"
            className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive"
          >
            {error}
          </p>
        ) : null}

        <div className="space-y-1.5">
          <Label htmlFor="team-member-email">Email address</Label>
          <Input
            id="team-member-email"
            type="email"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setError(null);
            }}
            placeholder="manager@riverside.test"
            autoComplete="email"
            autoFocus
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="team-member-role">Role</Label>
          <select
            id="team-member-role"
            className={`${selectClassName} h-10 w-full`}
            value={roleKey}
            onChange={(event) => setRoleKey(event.target.value as AssignableRoleKey)}
          >
            {options.map((option) => (
              <option key={option} value={option}>
                {roleLabels[option]}
              </option>
            ))}
          </select>
          <p className="text-xs leading-5 text-muted-foreground">
            {roleDetails.get(roleKey)?.description ?? roleDescriptions[roleKey]}
          </p>
        </div>

        <p className="rounded-xl border border-warning/25 bg-warning/10 px-3.5 py-2.5 text-xs leading-5 text-warning">
          New members join as active immediately. Share the organization name with them so they can
          switch to it after signing in.
        </p>
      </form>
    </Modal>
  );
}

function RemoveMemberDialog({
  organizationId,
  member,
  onClose,
  onRemoved,
}: {
  organizationId: string;
  member: Membership;
  onClose: () => void;
  onRemoved: (membership: Membership) => void;
}) {
  const mutation = useRemoveMember(organizationId);
  const [error, setError] = useState<string | null>(null);

  function handleRemove(): void {
    setError(null);
    mutation.mutate(member.id, {
      onSuccess: () => onRemoved(member),
      onError: (removeError) => setError(getErrorMessage(removeError)),
    });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={`Remove ${member.user.displayName}?`}
      description="They will immediately lose access to this organization. Their account and past audit history are kept."
      size="sm"
      closeDisabled={mutation.isPending}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
            Keep member
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={handleRemove}
            disabled={mutation.isPending}
          >
            {mutation.isPending ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 aria-hidden="true" />
            )}
            Remove member
          </Button>
        </div>
      }
    >
      {error ? (
        <p
          role="alert"
          className="rounded-xl border border-destructive/25 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive"
        >
          {error}
        </p>
      ) : null}
      <p className="text-sm leading-6 text-muted-foreground">
        <span className="font-semibold text-foreground">{member.user.email}</span> will be removed
        from <span className="font-semibold text-foreground">{roleLabels[member.roleKey]}</span>{' '}
        access. This cannot be undone from the team screen, but you can add them again later.
      </p>
    </Modal>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
}: {
  icon: LucideIcon;
  label: string;
  value: string | number;
}) {
  return (
    <Card className="gap-0 py-4">
      <CardContent className="flex items-center gap-3">
        <div className="grid size-10 place-items-center rounded-xl bg-secondary text-secondary-foreground">
          <Icon className="size-4.5" aria-hidden="true" />
        </div>
        <div>
          <p className="text-[0.6875rem] font-bold tracking-[0.12em] text-muted-foreground uppercase">
            {label}
          </p>
          <p className="mt-0.5 text-2xl leading-none font-semibold tabular-nums">{value}</p>
        </div>
      </CardContent>
    </Card>
  );
}

export function TeamPage() {
  const session = useSession();
  const organization = session.data?.organizations[0];
  const actorUserId = session.data?.user.id ?? '';
  const canRead = organization?.permissions.includes('member:read') ?? false;
  const canManage = organization?.permissions.includes('member:manage') ?? false;
  const canViewRoles = organization?.permissions.includes('role:read') ?? false;
  const membersQuery = useTeamMembers(canRead ? organization?.id : undefined);
  const rolesQuery = useTeamRoles(canViewRoles ? organization?.id : undefined);
  const updateMutation = useUpdateMemberRole(organization?.id);
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleKey | 'all'>('all');
  const [addOpen, setAddOpen] = useState(false);
  const [removingMember, setRemovingMember] = useState<Membership | null>(null);
  const [permissionRole, setPermissionRole] = useState<Role | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  if (!organization) {
    return null;
  }

  if (!canRead) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Administration"
          title="Team & access"
          description="Manage who can work in this organization and what they can do."
        />
        <EmptyState
          icon={ShieldCheck}
          title="You do not have access to the team directory"
          description="Ask an owner or administrator if you need to see the team."
        />
      </div>
    );
  }

  const members = membersQuery.data ?? [];
  const roles = rolesQuery.data ?? [];
  const filteredMembers = filterMembers(members, query, roleFilter);
  const actorRole = organization.roleKey;
  const canAdd = canManage && assignableRoles(actorRole).length > 0;
  const roleKeys = canViewRoles ? roles.map((role) => role.key) : roleOrder;
  const roleCards: Role[] =
    canViewRoles && roles.length > 0
      ? roles
      : roleOrder.map((key) => ({
          key,
          name: roleLabels[key],
          description: roleDescriptions[key],
          isSystem: true,
          permissions: [],
        }));

  const adminCount = members.filter(
    (member) => member.roleKey === 'owner' || member.roleKey === 'admin',
  ).length;
  const managerCount = members.filter((member) => member.roleKey === 'manager').length;
  const cashierCount = members.filter((member) => member.roleKey === 'cashier').length;

  function handleRoleChange(member: Membership, roleKey: AssignableRoleKey): void {
    if (roleKey === member.roleKey) {
      return;
    }

    setNotice(null);
    setActionError(null);
    updateMutation.mutate(
      { membershipId: member.id, input: { roleKey } },
      {
        onSuccess: (updated) => {
          setNotice(`${updated.user.displayName} is now ${roleWithArticle(updated.roleKey)}.`);
        },
        onError: (error) => setActionError(getErrorMessage(error)),
      },
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Administration"
        title="Team & access"
        description="See who works here, adjust system roles, and review what each role can do."
        actions={
          canAdd ? (
            <Button
              type="button"
              onClick={() => {
                setNotice(null);
                setActionError(null);
                setAddOpen(true);
              }}
            >
              <UserPlus aria-hidden="true" />
              Add member
            </Button>
          ) : null
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={UsersRound} label="Team members" value={members.length} />
        <StatCard icon={ShieldCheck} label="Owner & admins" value={adminCount} />
        <StatCard icon={UserCog} label="Managers" value={managerCount} />
        <StatCard icon={KeyRound} label="Cashiers" value={cashierCount} />
      </div>

      {notice ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-success/25 bg-success/10 px-4 py-3 text-sm text-success"
        >
          <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
          {notice}
        </div>
      ) : null}

      {actionError ? (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm text-destructive"
        >
          <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
          {actionError}
        </div>
      ) : null}

      <Card className="gap-0 overflow-hidden py-0">
        <div className="flex flex-col gap-3 border-b border-border px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <CardTitle>Team members</CardTitle>
            <CardDescription>
              {canManage
                ? 'Change a role from the row menu. Owners and your own membership are protected.'
                : 'You have read-only access to the team directory.'}
            </CardDescription>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search name or email"
                aria-label="Search team members"
                className="h-9 w-full pl-9 sm:w-64"
              />
            </div>
            <select
              aria-label="Filter by role"
              className={`${selectClassName} h-9 w-full sm:w-40`}
              value={roleFilter}
              onChange={(event) => setRoleFilter(event.target.value as RoleKey | 'all')}
            >
              <option value="all">All roles</option>
              {roleKeys.map((roleKey) => (
                <option key={roleKey} value={roleKey}>
                  {roleLabels[roleKey]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {membersQuery.isError ? (
          <div className="space-y-3 px-5 py-8 text-center">
            <p className="text-sm font-semibold">Could not load the team directory.</p>
            <p className="text-xs text-muted-foreground">{getErrorMessage(membersQuery.error)}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                void membersQuery.refetch();
              }}
            >
              Try again
            </Button>
          </div>
        ) : membersQuery.isLoading ? (
          <div className="space-y-3 p-5" aria-label="Loading team members">
            {[0, 1, 2].map((row) => (
              <div key={row} className="flex items-center gap-3">
                <Skeleton className="size-10 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3 w-40" />
                  <Skeleton className="h-3 w-56" />
                </div>
                <Skeleton className="h-6 w-20" />
              </div>
            ))}
          </div>
        ) : filteredMembers.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={UsersRound}
              title={
                members.length === 0 ? 'No team members yet' : 'No members match these filters'
              }
              description={
                members.length === 0
                  ? 'Add an existing RetailFlow account to give someone access.'
                  : 'Try a different name, email address, or role.'
              }
              action={
                members.length > 0 ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setQuery('');
                      setRoleFilter('all');
                    }}
                  >
                    Clear filters
                  </Button>
                ) : canAdd ? (
                  <Button type="button" size="sm" onClick={() => setAddOpen(true)}>
                    <UserPlus aria-hidden="true" />
                    Add member
                  </Button>
                ) : null
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <caption className="sr-only">
                Team members with name, email, role, status, and joined date
              </caption>
              <thead className="bg-muted/45 text-[0.6875rem] tracking-[0.1em] text-muted-foreground uppercase">
                <tr>
                  <th scope="col" className="px-5 py-3 font-semibold">
                    Member
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Role
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Joined
                  </th>
                  <th scope="col" className="px-5 py-3 text-right font-semibold">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredMembers.map((member) => {
                  const manageable =
                    canManage && canManageMember({ actorUserId, actorRole, member });
                  const isSelf = member.user.id === actorUserId;

                  return (
                    <tr key={member.id} className="align-middle">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div
                            className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary text-xs font-bold text-secondary-foreground"
                            aria-hidden="true"
                          >
                            {membershipInitials(member.user.displayName)}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate font-semibold">
                              {member.user.displayName}
                              {isSelf ? (
                                <span className="ml-2 text-[0.6875rem] font-medium text-muted-foreground">
                                  You
                                </span>
                              ) : null}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {member.user.email}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <RolePicker
                          member={member}
                          actorRole={actorRole}
                          actorUserId={actorUserId}
                          canManage={canManage}
                          pending={updateMutation.isPending}
                          onChange={(roleKey) => handleRoleChange(member, roleKey)}
                        />
                      </td>
                      <td className="px-4 py-3.5">
                        <MembershipStatusBadge status={member.status} />
                      </td>
                      <td className="px-4 py-3.5 text-xs whitespace-nowrap text-muted-foreground">
                        {formatDate(member.createdAt, organization.timezone)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        {manageable ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="size-8 text-muted-foreground hover:text-destructive"
                            aria-label={`Remove ${member.user.displayName}`}
                            onClick={() => {
                              setNotice(null);
                              setActionError(null);
                              setRemovingMember(member);
                            }}
                          >
                            <Trash2 aria-hidden="true" />
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-border px-5 py-3 text-xs text-muted-foreground">
          <p>
            Showing {filteredMembers.length} of {members.length}{' '}
            {members.length === 1 ? 'member' : 'members'}
          </p>
          <p>Members join instantly with an existing account.</p>
        </div>
      </Card>

      <section aria-labelledby="team-roles-heading" className="space-y-3">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="team-roles-heading" className="font-display text-lg font-semibold">
              Roles & permissions
            </h2>
            <p className="text-sm text-muted-foreground">
              {canViewRoles
                ? 'System roles are fixed. Review the permissions each one grants.'
                : 'System roles are fixed. Ask an owner or administrator for the full permission list.'}
            </p>
          </div>
        </div>

        {canViewRoles && rolesQuery.isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((card) => (
              <Skeleton key={card} className="h-36 rounded-2xl" />
            ))}
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {roleCards.map((role) => (
              <Card key={role.key} className="gap-3 py-4">
                <CardHeader className="px-4">
                  <div className="flex items-center gap-2">
                    <Badge variant={roleBadgeVariant(role.key)}>{roleLabels[role.key]}</Badge>
                    {role.key === 'owner' ? (
                      <ShieldCheck className="size-3.5 text-warning" aria-hidden="true" />
                    ) : null}
                  </div>
                  <CardTitle className="mt-2 text-sm">{role.name}</CardTitle>
                  <CardDescription className="text-xs">{role.description}</CardDescription>
                </CardHeader>
                <CardContent className="px-4">
                  {canViewRoles && role.permissions.length > 0 ? (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-muted-foreground">
                        {role.permissions.length} permissions
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2"
                        onClick={() => setPermissionRole(role)}
                      >
                        View
                      </Button>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      {role.key === 'cashier'
                        ? 'Sales and customer access'
                        : role.key === 'manager'
                          ? 'Store operations access'
                          : role.key === 'admin'
                            ? 'People and operations access'
                            : 'Full organization access'}
                    </p>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      {addOpen ? (
        <AddMemberDialog
          organizationId={organization.id}
          actorRole={actorRole}
          roles={roles}
          onClose={() => setAddOpen(false)}
          onAdded={(membership) => {
            setAddOpen(false);
            setNotice(
              `${membership.user.displayName} was added as ${roleWithArticle(membership.roleKey)}.`,
            );
          }}
        />
      ) : null}

      {removingMember ? (
        <RemoveMemberDialog
          organizationId={organization.id}
          member={removingMember}
          onClose={() => setRemovingMember(null)}
          onRemoved={(membership) => {
            setRemovingMember(null);
            setNotice(`${membership.user.displayName} was removed from the team.`);
          }}
        />
      ) : null}

      <Modal
        open={Boolean(permissionRole)}
        onClose={() => setPermissionRole(null)}
        title={permissionRole ? `${permissionRole.name} permissions` : 'Role permissions'}
        description="These permissions are enforced by the API and mirrored in navigation."
        size="md"
        footer={
          <div className="flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPermissionRole(null)}
            >
              Close
            </Button>
          </div>
        }
      >
        <div className="flex flex-wrap gap-1.5">
          {permissionRole?.permissions.map((permission) => (
            <code
              key={permission}
              className="rounded-md border border-border bg-muted/60 px-2 py-1 text-[0.6875rem] text-foreground"
            >
              {permission}
            </code>
          ))}
        </div>
      </Modal>
    </div>
  );
}
