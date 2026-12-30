# Semantic verification evaluation

## What this evaluates

The committed fixture corpus exercises the deterministic acceptance boundary around local semantic refinement. It covers faithful paraphrases, omissions, scope expansion, weakened constraints, removed exclusions, qualifier changes, contradictions, uncertainty, malformed verifier output, and a deliberately compromised verifier.

The harness records:
- accepted and rejected candidates;
- false rejections of known faithful examples;
- false acceptances of known unsafe examples;
- outcomes grouped by challenge category.

Run it with the normal test suite:

```sh
npm test -- src/intelligence/semantic-evaluation.test.ts
```

## Important interpretation

The fixture suite tests policy enforcement given known verifier decisions. It does **not** benchmark actual model quality, establish semantic equivalence, or measure production false-acceptance rates.

A deliberately compromised-verifier case is included. It demonstrates a known architectural weakness: if the verifier model incorrectly approves an unsafe rewrite while returning a perfectly valid response, the current two-pass pipeline cannot independently detect that lie. The evaluation report must expose this as a false acceptance rather than hide it.

Before semantic refinement can be enabled by default, run the same corpus against actual supported local models, have every source/proposed pair independently reviewed by humans, record model versions and inference settings, and measure false acceptance, false rejection, omission, contradiction, and scope-expansion rates. Do not interpret synthetic fixture pass rates as real model accuracy.
