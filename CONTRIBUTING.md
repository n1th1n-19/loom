# Contributing

Bug reports, new pictures, instruments and fixes are welcome.

1. Fork the repo, then run `pnpm install` and `pnpm dev`.
2. Make your change on a branch.
3. Run `pnpm build`. It type-checks the code as well as building it.
4. Open a pull request that says what changed. Add a screenshot if it can be seen.

Good places to start:

- **A picture:** write a function in `src/pictures.ts` and add it to the end of `PICTURES`. Check it on a phone-sized window too.
- **A set of dyes:** add six colours to `POTS` in `src/dyes.ts`.
- **An instrument:** add it to `src/instruments.ts`, and to the menu in `index.html`.

Please add recordings only if their licence allows reuse, and list them in `src/recordings/LICENSE.md`.

By contributing, you agree that your code is released under the project's MIT licence.
