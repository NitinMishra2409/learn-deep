# Glossary

## Track
A long-running line of study that progresses on its own, in parallel with the other Tracks. Current Tracks: **DSA** (C++ problem-solving, data structures, algorithms, with supporting maths), **Web Dev**, **Dev Tools** (Git, GitHub, Docker, etc.; terminal already done), **Maths** (B.Tech maths and discrete maths). New Tracks and Topics can be added at any time; no Track is ever "complete".
_Avoid_: course, subject

## Topic
One idea inside a Track, e.g. binary search, closures, git rebase. Topics are ordered within a Track. A Topic lives in exactly one Track but may **require** Topics from other Tracks (e.g. a DSA Topic requiring Maths number theory).

## Mastered
A Topic is Mastered only after passing both its **Breadth Check** (solved Problems of several different shapes using the Topic) and its **Depth Check** (answered why-questions and edge cases). The next Topic in that Track stays locked until then.
_Avoid_: done, completed, covered

## Session
One focused study block of about 25 minutes on a single Track. A **Light Session** (10–15 minutes, e.g. one Wrong Path or one Depth question) is the option for low-energy days and still counts toward the streak.

## Ask
A quick free-form question to the in-platform AI, outside the Attempt flow.

## Animation
A step-by-step, code-drawn playback of a concept on a small example, with a caption for each step, requested through Ask. While Ask is limited to hints, an Animation shows only the Topic on a generic example, never the Problem's own input.
_Avoid_: video, visualization, demo

## Progress
Where the learner currently stands in each Track: which Topics are finished, which is current. Lets any session resume without the learner re-explaining their background.

## Problem
A task that exercises one or more Topics. Comes first from the AI tutor, later also from known sites (LeetCode, Codeforces, etc.).

## Attempt
One effort by the learner on one Problem. Records, in order: the **First Idea** (written before any hint), each **Wrong Path**, the working approach, and at least one **Alternative Solution**. The reference solution stays hidden until the First Idea and Wrong Paths are written.
_Avoid_: submission, try

## Wrong Path
An approach that does not solve the Problem, recorded together with *why* it fails (counter-example, wrong output, too slow). Treated as the main learning output, not a by-product. In Web Dev projects a bug counts as a Wrong Path (what you assumed, why it broke); in Dev Tools a wrong command does; in Maths a wrong step does.

## Alternative Solution
A second, different correct approach to a Problem the learner has already solved.

## Fresh Problem
A new Problem on an already-studied Topic, used instead of revision. The learner never re-solves the same Problem.
_Avoid_: revision, flashcard

## Skill Gap
A Topic where the learner failed a Fresh Problem. Signals the skill was never really built, not merely forgotten; the Topic needs more work.

## Review
A session with Claude Code (weekly, or earlier on demand) in which the tutor reads all new Attempts, questions Wrong Paths, records Skill Gaps, decides Breadth/Depth Checks, and prepares the next **Batch** of Problems (about one week per Track).

## Tutor Notes
Written feedback, probing questions, and Check decisions left by the tutor on an Attempt during a Review. When essential follow-up questions remain open, the Attempt stays unreviewed until the learner addresses them.

## Batch
About one week of new Problems per Track, prepared by the tutor during a Review and sized to the Track's weekly Session rhythm.
_Avoid_: assignment, homework, sprint
