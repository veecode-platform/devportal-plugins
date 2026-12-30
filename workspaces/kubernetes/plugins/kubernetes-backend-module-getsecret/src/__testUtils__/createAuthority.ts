import { webcrypto } from 'crypto';
import * as x509 from '@peculiar/x509';

const crypto = webcrypto as Crypto;
const signingAlgorithm = {
  name: 'ECDSA',
  namedCurve: 'P-256',
  hash: 'SHA-256',
};

const generateKeys = () =>
  crypto.subtle.generateKey(signingAlgorithm, true, ['sign', 'verify']);

const toPem = async ({ privateKey }: CryptoKeyPair) =>
  x509.PemConverter.encode(
    await crypto.subtle.exportKey('pkcs8', privateKey),
    'PRIVATE KEY',
  );

export async function createAuthority(name: string) {
  const keys = await generateKeys();
  const root = await x509.X509CertificateGenerator.createSelfSigned(
    {
      name: `CN=${name}`,
      keys,
      signingAlgorithm,
      extensions: [new x509.BasicConstraintsExtension(true, undefined, true)],
    },
    crypto,
  );
  return {
    pem: root.toString('pem'),
    async issue(commonName: string, dnsName: string) {
      const leafKeys = await generateKeys();
      const leaf = await x509.X509CertificateGenerator.create(
        {
          subject: `CN=${commonName}`,
          issuer: root.subject,
          publicKey: leafKeys.publicKey,
          signingKey: keys.privateKey,
          signingAlgorithm,
          extensions: [
            new x509.SubjectAlternativeNameExtension([
              { type: 'dns', value: dnsName },
              { type: 'ip', value: '127.0.0.1' },
            ]),
          ],
        },
        crypto,
      );
      return { cert: leaf.toString('pem'), key: await toPem(leafKeys) };
    },
  };
}
