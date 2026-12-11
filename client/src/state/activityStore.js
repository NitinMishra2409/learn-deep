import { api } from '../lib/api.js';
import { createStore } from '../lib/store.js';

// What the learner has done, for Today now and the Track roadmap, Review hub and Command
// palette later. One refresh = two requests (never one per Problem):
//   topics      GET /api/progress  .topics  { [topicId]: { status: 'mastered'|'skill-gap'|'current'|'locked', lockedBy, breadth: {passed,total}, depth: {passed,total} } }
//   problems    GET /api/activity  .problems  { [problemId]: { track, topic, fresh, openAttemptId, attemptCount, wrongPathCount, hasTutorNotes, needsFollowUp, sealed } }
//   openAttempts, attention  same response (see src/activity.js)
// Problems of locked Topics are absent from `problems`; `sealed` ones carry no history.
// Call refreshActivity() when a screen mounts and after anything that changes Attempts.
export const activityStore = createStore({
  status: 'loading', // 'loading' | 'ready' | 'error'
  topics: {},
  problems: {},
  openAttempts: [],
  attention: { skillGaps: [], freshProblems: [], tutorNotes: [] },
});

export async function refreshActivity() {
  try {
    const [progress, activity] = await Promise.all([api.get('/api/progress'), api.get('/api/activity')]);
    activityStore.setState({ status: 'ready', topics: progress.topics, ...activity });
  } catch (err) {
    console.error(err);
    if (activityStore.getState().status === 'loading') activityStore.setState({ status: 'error' });
  }
}
