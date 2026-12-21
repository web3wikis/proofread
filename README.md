<div align="center">

# ⁁ Proofread

### Anthropic's Rattle proves programs correct. Proofread tells you, in plain English, what was proved.

**Paste a Rattle contract, get the guarantee in a sentence. Run it on a pull request, see every promise that got weaker.**

[**Try it in your browser**](https://web3wikis.github.io/proofread/) · [CLI](#use-it) · [GitHub Action](#on-every-pull-request) · [Agent skill](#in-your-coding-agent)

![license](https://img.shields.io/badge/license-MIT-1b1a17?style=flat-square) ![zero dependencies](https://img.shields.io/badge/dependencies-0-2f7d4f?style=flat-square) ![reads](https://img.shields.io/badge/reads-99.98%25%20of%20Rattle's%20contracts-d23b25?style=flat-square)

<img src="assets/demo.gif" alt="Proofread turning Rattle contracts into plain English, then flagging an edit that proves less" width="880">

</div>

## Why

On December 17, Anthropic released [Rattle](https://github.com/anthropics/rattle): a Rust-like language where you prove a program correct all the way down to the x86 bytes. It ships a verified zlib, a verified compiler and a verified ray tracer.

Every one of those guarantees lives in a contract like this:

```rattle
ensures { elim result [ | Ok n ↦ (n ≤ length out.new) × (twin.decode stream.now ≡ Some (take n out.new)) | … ] }
```

That is AnTT, a dependently typed proof language. Most people who star Rattle cannot read it yet, and Rattle's own README lists **contract legibility** as an open question:

> *How can we make contracts legible to human readers that aren't familiar with AnTT?*

Proofread is one answer. It reads the contract and writes the sentence:

> When the result is `Ok n`, `n` is at most the length of `out` after the call and the reference `decode` of `stream` gives back the first `n` items of `out` after the call.

No compiler, no Bazel, no 32 GB of RAM. It is a reader, so it runs anywhere Node or a browser runs.

## What Anthropic proved, in English

Straight from Proofread, run on the flagship examples in the Rattle repo:

| Program | The contract | What it says |
|---|---|---|
| **zlib** `compress` | `twin.decode (take result out.new) ≡ Some data.now` | The reference `decode` of the first `result` items of `out` after the call gives back `data`. |
| **zlib** `round_trip` | `result ≡ Some data.now` | It always succeeds and returns `data`. |
| **compiler** `compile` | `Prints result (twin.interpret expr)` | Running the result prints exactly the reference `interpret` of `expr`. |
| **ray tracer** `render` | `result ∈ picture (3 ÷ 100_000) net scene.now` | The result is one of `picture`(3 ÷ 100_000, `net`, `scene`). |
| **Vec** `push` | `self.new ≡ self.old ++ [ value ]` | `self` ends up as it was, with [`value`] added at the end. |
| **Vec** `at` | `requires { index < length self.now }` | Assumes `index` is less than the length of `self`. (That is why `at` needs no bounds check.) |

These crates are marked total, so Proofread also tells you that each function **never panics** and, apart from the ray tracer's `render`, which waits on threads, **always finishes**.

Across the whole Rattle repository:

```
$ proofread rattle/ --stats
8002 files, 41429 functions with contracts
52613 proved statements, 42821 assumptions
34783 functions proved to always finish without panicking
99.98% of statements read into English, in 10.2 s
```

## Is it weaker?

Here is the part that matters once AI agents write the proofs.

A proof can only fail if the contract asks for something the code does not do. So the easiest way to make a stubborn proof pass is to **ask for less**: drop an `ensures`, add a `requires`, mark the function `#[partial]`. Everything still verifies. The green check means less than it did yesterday, and nothing tells you.

`proofread diff` tells you:

```
$ proofread diff examples/weaker/before.rt examples/weaker/after.rt

2 functions changed what they prove, 2 got weaker

compress  weaker
   − No longer proves (short): the result is at most the reference stored_size of the length of data.
   − Now assumes: the length of data is at most 65535.

decompress  weaker
   − No longer proves: when the result is Ok n, n is at most the length of out after the call
     and the reference decode of stream gives back the first n items of out after the call.
   + Now proves: when the result is Ok n, n is at most the length of out after the call.
   − Lost: "Always finishes, never panics"
   − Now: may run forever or panic
```

Review the promise, not the proof. Proofread puts weaker functions first and can fail the build on them.

## Use it

### In your terminal

```sh
npx github:web3wikis/proofread path/to/crate          # explain every contract
npx github:web3wikis/proofread diff --git main         # what this branch did to the proofs
npx github:web3wikis/proofread diff before.rt after.rt
```

Options: `--md` for Markdown, `--json` for tools, `--fn name` for one function, `--stats` for counts, `--fail-on-weaker` to exit 1 when anything got weaker.

When a crate has a `specs/` folder, Proofread reads the `--` comments above each definition and adds them as a glossary under the function, so `Grows` or `IsAt` come with the author's own explanation.

### On every pull request

```yaml
# .github/workflows/proofread.yml
name: Proofread
on: pull_request
jobs:
  proofs:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }
      - uses: web3wikis/proofread@main
        with:
          fail-on-weaker: true
```

The job summary shows what the pull request did to each contract, in English, weaker ones first.

### In your coding agent

Copy [`skills/proofread`](skills/proofread/SKILL.md) into your agent's skills folder (it follows the Agent Skills format, like the two skills that ship with Rattle). The agent then explains contracts in plain English, and before it says a Rattle change is done, it checks its own diff and tells you about any contract it made weaker instead of letting a passing proof hide it.

### In your browser

[web3wikis.github.io/proofread](https://web3wikis.github.io/proofread/) has the examples above, a side-by-side "is it weaker?" checker, share links and "save as image" for any function card. Nothing you paste leaves the page.

### As a library

```js
import { explainSource } from 'proofread-rattle';
import { diffSources } from 'proofread-rattle/diff';

for (const fn of explainSource(source)) {
  console.log(fn.name, fn.items.map(i => i.text));
}
```

## How it works

1. **Extract.** Finds each `fn` and its `requires`, `ensures`, `requires*`, `ensures*`, `panics_only_if`, `total_if` and `always` clauses, plus `#[total]`, `#[partial]`, `#[never_panics]`, `#[unconfined]` and the crate's `#![total]`.
2. **Parse.** A small Pratt parser for the AnTT that contracts use: `≡ × ⊎ → ↔ ≤ < ∈ ++ ∷`, `λ`, `elim … [ | … ↦ … ]`, `(x : T) →` binders, records, `let … in`, implicit `{l}` arguments and `.old / .new / .now`.
3. **Say it.** Turns the tree into English: `result ≡ x` becomes "it returns x", `self.new ≡ self.old` becomes "`self` is left unchanged", `elim` becomes one sentence per case, and a conjunction becomes one statement per part, so a diff can point at exactly the part that went missing.
4. **Compare.** `diff` matches functions by name and statements by their normalized AnTT, then sorts the changes: a dropped promise, a new assumption or a lost "always finishes" is weaker; the opposite is stronger.

It has zero dependencies and the same code runs in Node and in the browser.

## What it does not do

- It **does not check proofs.** Rattle does that. Proofread reads the contract that the proof is about.
- The English is a reading aid. When a precise question matters, the AnTT is the source of truth, and every sentence links back to it (the AnTT button on the web, `code` in JSON).
- Names it does not know stay as names, such as `IsAt`(`self`, `index`, the result). Run it inside a crate and the spec author's own comments explain them.
- Matching by function name means overloaded names in one file are skipped by `diff` rather than guessed.

## Roadmap

- [ ] Explain `spec` blocks, `ghost` fields and type invariants
- [ ] A VS Code hover that shows the English for the clause under the cursor
- [ ] PR comments with one suggestion per weaker statement
- [ ] More phrasing for the most common predicates in `std`

Pull requests are welcome, especially better English for predicates you use.

## Credits

Rattle and AnTT are by Anthropic, released as a research preview under Apache-2.0. The example contracts in `examples/` and `docs/` and the glossary in `docs/glossary.json` are quoted from that repository; see [NOTICE](NOTICE).

Proofread is independent and unofficial. It is not affiliated with or endorsed by Anthropic.

MIT © web3wikis
