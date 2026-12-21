import { Types } from 'mongoose';
import { Activity, Team, User, Workout } from '../models/index.js';

export async function listActivities() {
  return Activity.find().lean();
}

type HttpError = Error & { status: number };

function httpError(message: string, status: number): HttpError {
  return Object.assign(new Error(message), { status });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requiredText(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw httpError(`${field} is required`, 400);
  }
  return value.trim();
}

function objectId(value: unknown, field: string): Types.ObjectId {
  if (typeof value !== 'string' || !/^[\da-f]{24}$/i.test(value)) {
    throw httpError(`${field} must be a valid ID`, 400);
  }
  return new Types.ObjectId(value);
}

export async function createActivity(input: unknown) {
  if (!isRecord(input)) throw httpError('Activity details are required', 400);

  const userId = objectId(input.userId, 'userId');
  const teamId = objectId(input.teamId, 'teamId');
  const type = requiredText(input.type, 'type');
  const minutes = input.minutes;
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes < 1) {
    throw httpError('minutes must be a positive number', 400);
  }

  const [user, team] = await Promise.all([
    User.findById(userId).select('_id'),
    Team.findById(teamId).select('_id'),
  ]);
  if (!user || !team) throw httpError('The selected user or team does not exist', 404);

  return Activity.create({
    user: user._id,
    team: team._id,
    type,
    minutes,
    points: minutes,
    occurredAt: new Date(),
  });
}

export async function listTeams() {
  return Team.find().lean();
}

export async function createTeam(input: unknown) {
  if (!isRecord(input)) throw httpError('Team details are required', 400);

  const name = requiredText(input.name, 'name');
  const mascot = requiredText(input.mascot, 'mascot');
  if (input.members !== undefined && !Array.isArray(input.members)) {
    throw httpError('members must be a list of user IDs', 400);
  }

  const members = (input.members ?? []).map((member) => objectId(member, 'member ID'));
  if (members.length > 0) {
    const distinctIds = new Set(members.map((member) => member.toString()));
    const existingUsers = await User.countDocuments({ _id: { $in: [...distinctIds] } });
    if (existingUsers !== distinctIds.size) throw httpError('One or more team members do not exist', 404);
  }

  return Team.create({ name, mascot, members: [...new Map(members.map((member) => [member.toString(), member])).values()] });
}

export async function getLeaderboard() {
  const [teams, pointTotals] = await Promise.all([
    Team.find().select('name').lean(),
    Activity.aggregate<{ _id: Types.ObjectId; totalPoints: number }>([
      { $group: { _id: '$team', totalPoints: { $sum: '$points' } } },
    ]),
  ]);
  const totalsByTeam = new Map(pointTotals.map(({ _id, totalPoints }) => [_id.toString(), totalPoints]));
  return teams
    .map((team) => ({ teamName: team.name, totalPoints: totalsByTeam.get(team._id.toString()) ?? 0 }))
    .sort((left, right) => right.totalPoints - left.totalPoints || left.teamName.localeCompare(right.teamName))
    .map((team, index) => ({ ...team, rank: index + 1 }));
}

function focusForActivity(type: string): string {
  const normalizedType = type.toLowerCase();
  if (['run', 'cycle', 'walk'].includes(normalizedType)) return 'endurance';
  if (['weightlifting', 'weights'].includes(normalizedType)) return 'strength';
  return normalizedType;
}

export async function suggestWorkouts(userEmail: string) {
  const user = await User.findOne({ email: userEmail.trim().toLowerCase() }).lean();
  if (!user) throw httpError('User not found', 404);

  const [recentActivity, workouts] = await Promise.all([
    Activity.findOne({ user: user._id }).sort({ occurredAt: -1, _id: -1 }).lean(),
    Workout.find().lean(),
  ]);
  const recentFocus = recentActivity ? focusForActivity(recentActivity.type) : undefined;
  const goalFocus = user.fitnessGoal?.trim().toLowerCase();
  const preferredFocus = [recentFocus, goalFocus].find(
    (focus) => focus && workouts.some((workout) => workout.focus.toLowerCase() === focus),
  );
  const orderedWorkouts = [...workouts].sort(
    (left, right) => Number(right.focus.toLowerCase() === preferredFocus) - Number(left.focus.toLowerCase() === preferredFocus),
  );

  return orderedWorkouts.map((workout) => ({
    ...workout,
    reason: recentActivity && workout.focus.toLowerCase() === recentFocus
      ? `Recommended based on your recent ${recentActivity.type} activity.`
      : workout.focus.toLowerCase() === goalFocus
        ? `Matches your ${user.fitnessGoal} fitness goal.`
        : 'Recommended to support your fitness routine.',
  }));
}

export { User };
