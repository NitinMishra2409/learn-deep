# Local fake GitHub (Gitea)

Gitea in Docker for Dev Tools drills that need a remote, pull requests or collaboration.
It listens on `http://localhost:3030` (this machine only). Data lives in the Docker volume
`learn-deep-gitea_gitea-data`, so nothing is written into the repo.

Run these from the repo root.

## Start / stop

```sh
docker compose -f gitea/docker-compose.yml up -d     # start
docker compose -f gitea/docker-compose.yml down      # stop (keeps users and repos)
docker compose -f gitea/docker-compose.yml down -v   # stop and wipe all data
```

The install wizard is skipped. Sign-up is off, so create users from the command line.

## Create a user (once)

```sh
docker compose -f gitea/docker-compose.yml exec -u git gitea \
  gitea admin user create --username learner --password learner123 \
  --email learner@example.com --admin --must-change-password=false
```

Log in at http://localhost:3030 with `learner` / `learner123`. Run it again with another
username to get a second "collaborator".

## Push a repo

Pushing to a repo that doesn't exist yet creates it (private by default):

```sh
cd some-practice-folder
git remote add origin http://localhost:3030/learner/drill.git
git push -u origin main        # asks for learner / learner123
```

## Open a pull request

```sh
git checkout -b feature
# ...edit, commit...
git push -u origin feature
```

Then open http://localhost:3030/learner/drill, click **New Pull Request**, pick
`feature` into `main`, and create it. Or with the API:

```sh
curl -u learner:learner123 -H 'Content-Type: application/json' \
  -d '{"head":"feature","base":"main","title":"My change"}' \
  http://localhost:3030/api/v1/repos/learner/drill/pulls
```
