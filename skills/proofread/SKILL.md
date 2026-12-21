---
name: proofread
description: Explain what a Rattle contract proves in plain English, and check that an edit to Rattle code did not quietly weaken a contract. Use when reading, writing, reviewing or proving Rattle (.rt) code or the AnTT inside requires, ensures, panics_only_if or total_if clauses.
---

# Proofread: Rattle contracts in plain English

Rattle contracts are AnTT propositions. A proof can only show what the contract asks for, so the contract is the thing a human has to trust. This skill helps you read contracts aloud and keeps you honest when you change them.

## Explaining a contract

Run the CLI from this repository (Node 18 or later, no install step):

```sh
node <path-to-proofread>/bin/proofread.mjs path/to/file_or_crate.rt --md
node <path-to-proofread>/bin/proofread.mjs path/to/crate --fn function_name --md
```

Use its sentences when you explain a function to the user. Quote the AnTT next to the sentence when precision matters. Do not claim more than the sentence says: "returns `x`" is about the value when the function returns, and only "always finishes" (from `#[total]` or `#![total]`) says that it returns.

## Before you say a Rattle change is done

1. Run the diff against the branch you started from:

   ```sh
   node <path-to-proofread>/bin/proofread.mjs diff --git <base-ref> --md
   ```

2. If any function is listed as **weaker** (a promise dropped, a new assumption, "always finishes" lost, `#[partial]` or `#[unconfined]` added), tell the user in your reply, in plain words, which function and what it no longer promises.
3. Never weaken a contract to make a proof pass without saying so. If a proof only goes through with a weaker contract, stop and ask the user whether that is acceptable, and show them the diff output.
4. A stronger or reworded contract needs no warning, but mention it in your summary.

## Reading the output

- **Assumes**: what each caller has to prove (`requires`). Nothing checks it at run time.
- **Proves**: what holds when the function returns (`ensures`, `always`).
- **Limits**: when it is sure to finish (`total_if`) and when it may panic (`panics_only_if`).
- `x` before the call / after the call: `x.old` and `x.new` for a `&mut`; plain `x` is `x.now`.
- "the reference `f`": a `twin.f` definition, the AnTT copy of a reference implementation.
