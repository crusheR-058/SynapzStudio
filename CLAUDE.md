# Working on Synapz

`main` is what people have. A push to it puts the website live, and
[`release.yml`](.github/workflows/release.yml) sends everyone who installed the apps a new
version. [`README.md`](README.md) explains the parts and how to build them.

## Ship finished work

The owner wants every finished change committed, pushed and released without being asked
each time. When a change is done:

1. **Check it.** All of these pass:
   - `npx tsc --noEmit`, `npm test` and `npm run build`
   - for `mobile/` and `core/`: `npx tsc --noEmit` in `mobile/`
   - for `src-tauri/`: `cargo test` in there
2. **Commit it**, in the style of `git log`: your own changes only, not what else lies
   around in the folder.
3. **Push it to `main`**: `git fetch origin`, `git rebase origin/main`,
   `git push origin HEAD:main`.
4. **Follow the release** in the background until GitHub shows the new version as the
   latest, about a quarter of an hour, and tell the owner its number. A run that fails is
   tried once more by itself. If that fails too, repair it: until then nobody gets the
   change. A push that changes nothing in the apps starts no release.

Nobody looks at a version before people get it, and a bad one can only be replaced by a
newer one. So work that is half done, or that the owner wants to see first, stays on its
branch; say so when that is the case.

The workflow counts the versions and makes the tags. For a bigger step, raise the version
in `package.json`.

## Take extra care with

- **Updating** (`src-tauri/src/updates.rs`, `plugins.updater` in `tauri.conf.json`,
  `scripts/update-feeds.mjs`, the signing keys): once it breaks, the repair can't reach
  anyone either. Before such a change goes to `main`, see an installed app update with it.
- **The database** (`supabase/`): a push doesn't touch it. Run the SQL on the live
  database before the code that needs it goes out, and keep it working for older apps,
  because on phones people install new versions themselves.
- **What you write down**: this repository is public. Keys, personal data and notes on
  open security holes stay out of it, commit messages included.
