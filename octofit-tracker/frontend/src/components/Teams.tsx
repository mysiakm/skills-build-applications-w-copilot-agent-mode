import { getJson } from '../api/client.js';
import { CapabilityCard } from './CapabilityCard.js';

type Team = { name: string; mascot: string; members: string[] };

export default function Teams() {
  return (
    <CapabilityCard
      title="Teams"
      description="Manage teams and members."
      emptyMessage="No teams yet."
      load={async () => (await getJson<{ teams: Team[] }>('/api/teams')).teams}
      renderItem={(team) => <>{team.name} — {team.mascot}; {team.members.length} members</>}
    />
  );
}
