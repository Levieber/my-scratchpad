// Proof that a downloaded file was built by this repository's release workflow: GitHub's artifact
// attestation for its digest (a Sigstore bundle, signed keylessly with the workflow's OIDC
// identity), checked against the signer pinned in shared/domain/release.ts. No key is stored anywhere.
import { X509Certificate } from "node:crypto";

import { isReleaseSigner, OIDC_ISSUER } from "@/shared/domain/release";

export type Bundle = {
  verificationMaterial?: {
    certificate?: { rawBytes?: string };
    x509CertificateChain?: { certificates?: { rawBytes?: string }[] };
  };
  dsseEnvelope?: { payload?: string };
};

const certificateOf = (bundle: Bundle) => {
  const material = bundle.verificationMaterial;
  const raw =
    material?.certificate?.rawBytes ?? material?.x509CertificateChain?.certificates?.[0]?.rawBytes;
  return raw ? new X509Certificate(Buffer.from(raw, "base64")) : null;
};

/** The sha256 digests an attestation's statement is about (its `subject`). */
export const subjectsOf = (bundle: Bundle): string[] => {
  try {
    const statement = JSON.parse(
      Buffer.from(bundle.dsseEnvelope?.payload ?? "", "base64").toString(),
    );
    return (statement.subject ?? []).flatMap((s: { digest?: { sha256?: string } }) =>
      s.digest?.sha256 ? [s.digest.sha256] : [],
    );
  } catch {
    return [];
  }
};

/** Whether the bundle's certificate names the release workflow, and its statement is about `digest`. */
export const isFromRelease = (bundle: Bundle, digest: string) => {
  try {
    const cert = certificateOf(bundle);
    return Boolean(
      cert && isReleaseSigner(cert.subjectAltName ?? "") && subjectsOf(bundle).includes(digest),
    );
  } catch {
    return false;
  }
};

/** What checks a bundle's signature and certificate chain; Sigstore's, unless a test gives another. */
export type CheckSignature = (bundle: Bundle) => Promise<void>;

const sigstoreCheck: CheckSignature = async (bundle) => {
  const [{ bundleFromJSON }, { getTrustedRoot }, { toSignedEntity, toTrustMaterial, Verifier }] =
    await Promise.all([
      import("@sigstore/bundle"),
      import("@sigstore/tuf"),
      import("@sigstore/verify"),
    ]);
  // The signature, the certificate's chain to Sigstore's roots, and its log entry; who signed is
  // checked in isFromRelease, which a certificate identity option can't say (it matches exactly).
  const trustedRoot = await getTrustedRoot();
  const verifier = new Verifier(toTrustMaterial(trustedRoot));
  verifier.verify(toSignedEntity(bundleFromJSON(bundle)), {
    extensions: { issuer: OIDC_ISSUER },
  });
};

/**
 * Resolves when one of `bundles` proves the file with sha256 `digest` came from the release
 * workflow; rejects with why not.
 */
export const verifyAttestation = async (
  digest: string,
  bundles: Bundle[],
  check: CheckSignature = sigstoreCheck,
) => {
  const mine = bundles.filter((b) => isFromRelease(b, digest));
  if (mine.length === 0)
    throw new Error("no attestation from this project's release workflow covers the file");
  let last: unknown;
  for (const bundle of mine) {
    try {
      await check(bundle);
      return;
    } catch (e) {
      last = e;
    }
  }
  throw new Error(
    `the attestation's signature is not valid (${last instanceof Error ? last.message : String(last)})`,
  );
};
