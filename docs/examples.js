// Contracts from Anthropic's Rattle repository (Apache-2.0, Copyright 2026 Anthropic PBC),
// shortened to their signatures and clauses. Bodies are elided.
export const EXAMPLES = [
  {
    id: 'zlib',
    title: 'zlib, proved',
    note: 'The top-level theorem of the verified zlib in examples/zlib. The crate is marked total.',
    src: `#![total]

pub fn compress(data: &[u8], level: u8, out: &mut [u8]) -> usize
    requires { twin.stored_size (length data.now) ≤ length out.old }
    ensures decodes { twin.decode (take result out.new) ≡ Some data.now }
    ensures short { result ≤ twin.stored_size (length data.now) }
    ensures window { take 1 (take result out.new) ≡ [ 0x78 ] }
{ … }

pub fn decompress(stream: &[u8], out: &mut [u8]) -> Result<usize, Error>
    ensures {
        elim result [
          | Ok n ↦ (n ≤ length out.new) × (twin.decode stream.now ≡ Some (take n out.new))
          | Err Error.Invalid ↦ twin.decode stream.now ≡ None
          | Err Error.TooSmall ↦ (all : List ℕ) → twin.decode stream.now ≡ Some all → length out.new < length all
        ]
    }
{ … }`,
  },
  {
    id: 'roundtrip',
    title: 'Round trip',
    note: 'Follows from the two zlib contracts with no hand-written proof.',
    src: `#![total]

fn round_trip(data: &[u8], level: u8) -> Option<Vec<u8>>
    ensures { result ≡ Some data.now }
{ … }`,
  },
  {
    id: 'compiler',
    title: 'A verified compiler',
    note: 'examples/exprc: the generated x86 executable prints what the interpreter returns.',
    src: `#![total]

pub fn eval(&self) -> u64
    ensures { word result ≡ twin.eval self.now }
{ … }

pub fn interpret(expr: &Expr) -> String
    ensures { result ≡ twin.interpret expr.now }
{ … }

pub fn compile(expr: Expr) -> Vec<u8>
    ensures { Prints result (twin.interpret expr) }
{ … }`,
  },
  {
    id: 'raytracer',
    title: 'Ray tracer',
    note: 'examples/ray_tracer: every scene gives a picture that the physics allows.',
    src: `#![total]

/// For every scene this ends, doesn't panic, and gives a picture that the spec allows.
pub fn render<level l>(scene: &Scene) -> Vec<Color>
where
    l >= 1,
    logic l
    ensures { result ∈ picture (3 ÷ 100_000) net scene.now }
    total_if { 100 < this-call.lock_limit }
{ … }`,
  },
  {
    id: 'vec',
    title: 'Vec',
    note: 'tests/programs/vec: no bounds check in at, because every caller proves the index is in range.',
    src: `impl<T> Vec<T> {
    #[total]
    pub fn push(&mut self, value: T)
        ensures { self.new ≡ self.old ++ [ value ] }
    { … }

    #[total]
    pub fn pop(&mut self) -> Option<T>
        ensures if_empty { result ≡ None → (self.old ≡ []) × (self.new ≡ []) }
        ensures otherwise_last { (last : T) → result ≡ Some last → self.old ≡ self.new ++ [ last ] }
    { … }

    #[total]
    pub fn at(&self, index: usize) -> &T
        requires { index < length self.now }
        ensures { specs.IsAt self.now index result.now }
    { … }
}`,
  },
  {
    id: 'max',
    title: 'max',
    note: 'The first contract in the Rattle guide.',
    src: `#[total]
pub fn max(x: u8, y: u8) -> u8
    ensures { result ≡ specs.larger x y }
{
    if x < y { y } else { x }
}`,
  },
];

// A change that still verifies but proves less. This is the review that matters
// once an agent writes the proofs.
export const DIFF_EXAMPLE = {
  before: EXAMPLES[0].src,
  after: `#![total]

pub fn compress(data: &[u8], level: u8, out: &mut [u8]) -> usize
    requires { twin.stored_size (length data.now) ≤ length out.old }
    requires { length data.now ≤ 65535 }
    ensures decodes { twin.decode (take result out.new) ≡ Some data.now }
    ensures window { take 1 (take result out.new) ≡ [ 0x78 ] }
{ … }

#[partial]
pub fn decompress(stream: &[u8], out: &mut [u8]) -> Result<usize, Error>
    ensures {
        elim result [
          | Ok n ↦ n ≤ length out.new
          | Err Error.Invalid ↦ twin.decode stream.now ≡ None
          | Err Error.TooSmall ↦ (all : List ℕ) → twin.decode stream.now ≡ Some all → length out.new < length all
        ]
    }
{ … }`,
};
