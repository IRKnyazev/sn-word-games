# Security policy

## Reporting a vulnerability

Please **don't open a public issue** for a security problem. Use GitHub's
[private vulnerability reporting](https://github.com/IRKnyazev/sn-word-games/security/advisories/new)
instead. This project is maintained on a best-effort basis, so there's no
promised response time.

Things worth reporting:

- the plugin sending anything other than plain puzzle requests;
- a log line that leaks answers, clue text or document names;
- a way for a puzzle feed to make the plugin write outside its own folders.

## What the plugin does with your data

See [Privacy](README.md#privacy) in the README. In short:

- no account, no login, no tracking;
- puzzles are downloaded from the publishers' own sites;
- the log stays on your Supernote unless you share it.
