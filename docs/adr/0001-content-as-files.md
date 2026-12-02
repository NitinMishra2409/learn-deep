# Content lives as plain files, one folder per Track

All learning content (Tracks, Topics, Problems, test cases) and all learner data (Attempts, Progress, Ask history) are stored as plain files in this repo, one folder per Track. The app only reads and writes these files; it holds no content in code or in a database.

We chose this because Tracks are open-ended (Maths, Web Dev and Dev Tools never "finish") and new Tracks will be added, so adding content must never need a code change. It also lets Claude Code act as the tutor by reading and writing the same files directly, and the whole history is backed up with a single `git push`.

## Considered options

- **Database (SQLite)**: better querying, but Claude Code and the learner can't edit or read it easily, and backups and diffs are worse.
- **Content hard-coded in the app**: simplest at the start, but every new Topic would need a code change.
