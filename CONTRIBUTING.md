# Contributing

Issues and pull requests are welcome, in English or Korean. For anything bigger than a fix, open an issue first so we can agree on it.

You need Node 24 and Orca 1.4.300 or newer. From the repository folder:

```sh
node --test "test/*.test.ts"
orca plugin types .
orca plugin validate .
orca plugin check .
```

The tests don't run on macOS in CI, so run them on a real Mac before merging. If you don't have a Mac, just open your pull request: we run them on ours before we merge it.

To try your copy, add the folder under Settings → Plugins → Development folders.

- Use made-up chats in tests, issues and screenshots.
- CoT only reads Orca's database. Its one network request asks GitHub once a day whether a newer version is out. Please do not add others.
- Screen text comes in English and Korean, in `src/strings.ts`. If you only know one, leave the other to us.
