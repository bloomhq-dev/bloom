# Helping with Bloom

Bloom is a small project on top of [Orca](https://github.com/stablyai/orca). Ideas and reports of problems are welcome as [issues](https://github.com/bloomhq-dev/bloom/issues/new/choose). A security hole goes [another way](SECURITY.md).

**Open an issue before you write code.** Bloom has its own design and small aims, so a change can be good and still not fit. There is no promise that a pull request is taken or answered soon.

- **Is it about Orca?** What is the same in Orca is better repaired there, for everyone. Bloom takes in each new Orca.
- **Build it:** [Build it yourself](../README.md#build-it-yourself) in the README, and [`blood/mac/README.md`](../blood/mac/README.md) for Bloom Dev, a second app to try changes in.
- **The code:** [`docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md) says what stands where, and [`docs/STYLEGUIDE.md`](../docs/STYLEGUIDE.md) how things look.

## Checks

Two checks run on every pull request:

- **Check:** types, lint, format, the name Bloom in every text, and the tests. Some tests of Orca fail here through no fault of yours; they stand in [`blood/checks/known-failures.json`](../blood/checks/known-failures.json), each with its reason.
- **Safety:** keys in the change, and unsafe packages when the packages change.

Before you push, this does most of it:

```sh
pnpm install
pnpm tc:node && pnpm tc:web && pnpm tc:cli
pnpm exec oxlint --quiet src && pnpm exec oxfmt --check src
pnpm check:bloom-name
pnpm check:bloom-icons
pnpm test path/to/a.test.ts --maxWorkers=2
```
