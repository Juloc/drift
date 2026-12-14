# Lessons of drift

Three lines each: what happened, why, what prevents it now (C-19). Base's own list is `base/LESSONS.md`.

- **2026-12-14, a shared scratch folder lost its logs.** One build agent ran `rm *.log` in the scratch folder that all agents of the chat share and deleted the others' logs. Every agent now gets its own subfolder of the scratch folder in its brief and deletes only inside it.
- **2026-12-14, the release push stopped after nine minutes.** The history had grown by about 300 MB of car models and the push ran under a time limit that the line of that evening could not meet. Large pushes go commit by commit along the first parents, with no time limit on a step that holds a big commit, and the size of what is to be pushed is looked at before a release is promised.
- **2026-12-14, nine agents built side by side and merged at the end.** One branch was 37 commits behind with nothing committed, and two built on the same file. Every brief now says: commit small, merge `dev` after each larger step, report each usable part at once; a file map says who owns what; one integration agent merges all branches on a trial branch each round.
- **2026-12-14, an edit of a block at the end of `pass.css` cut off rules another branch had added after it.** The block was replaced by a script that wrote "everything from my first line to the end of the file" new, and a merge had put the practice ground's rules behind it in the meantime. A block in a shared file is replaced from its first to its own last line only, and `git diff` is read before the commit, not after.
