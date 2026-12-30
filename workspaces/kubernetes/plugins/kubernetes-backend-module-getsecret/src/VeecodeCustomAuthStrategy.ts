import { LoggerService } from '@backstage/backend-plugin-api';
import { ServiceAccountStrategy } from '@backstage/plugin-kubernetes-backend';
import { promises as fs } from 'fs';
import { KubeConfig, CoreV1Api } from '@kubernetes/client-node';
import https from 'https';
import { URL } from 'url';

import {
  AuthMetadata,
  ClusterDetails,
  KubernetesCredential
} from '@backstage/plugin-kubernetes-node';

/**
 * Describes a failed secret request without quoting a credential. An error without a code can
 * carry a line of the kubeconfig, a request header or the response in its message, so only its
 * name is used.
 */
function describeError(error: any): string {
  if (typeof error?.code === 'number') {
    const message = readStatusMessage(error.body);
    return `HTTP ${error.code}${message ? `: ${message}` : ''}`;
  }
  if (typeof error?.code === 'string') {
    return error.message;
  }
  return `${
    error?.name ?? 'Unknown error'
  } (its message can carry credentials and is not shown)`;
}

/** Reads the message of the Status object that the Kubernetes API sends with a refused request. */
function readStatusMessage(body: unknown): string | undefined {
  try {
    const { kind, message } = JSON.parse(String(body));
    return kind === 'Status' && typeof message === 'string'
      ? message
      : undefined;
  } catch {
    return undefined;
  }
}

const TOKEN_SOURCES = ['secret', 'env', 'file'];

/** Says that the cluster has a token of its own. getCredential reads the token from its source. */
const TOKEN_PLACEHOLDER = 'placeholder-token-is-read-from-secretName';

export class VeecodeCustomAuthStrategy extends ServiceAccountStrategy {
  
  constructor(
    private readonly logger: LoggerService,
    private readonly fetchSecretWithRawHttps: boolean,
  ) {
    super();
    this.logger.debug('VEECODE: VeecodeCustomAuthStrategy constructor');
  }

  /**
   * Helper to read authMetadata supporting both:
   * - Config-based clusters: unprefixed keys (secretName, namespace, source, tokenName)
   * - Catalog-based clusters: prefixed keys (vee.codes/secret-name, vee.codes/secret-namespace, etc.)
   */
  private getAuthMetadataValue(authMetadata: AuthMetadata, key: string, defaultValue?: string): string | undefined {
    // Try prefixed version first (catalog annotations)
    const prefixedKey = `vee.codes/${key}`;
    const prefixedValue = authMetadata[prefixedKey];
    if (prefixedValue !== undefined) {
      return prefixedValue;
    }
    
    // Fall back to unprefixed version (config authMetadata)
    const unprefixedValue = authMetadata[key];
    if (unprefixedValue !== undefined) {
      return unprefixedValue;
    }
    
    return defaultValue;
  }

  /** Reads where the token comes from, in both prefixed and unprefixed locations. */
  private getTokenSource(authMetadata: AuthMetadata) {
    return {
      secretName:
        this.getAuthMetadataValue(authMetadata, 'kubernetes-secret-name') ||
        this.getAuthMetadataValue(authMetadata, 'secretName'),
      source:
        this.getAuthMetadataValue(authMetadata, 'kubernetes-secret-source') ||
        this.getAuthMetadataValue(authMetadata, 'source') ||
        'secret',
    };
  }

  public async getCredential(
    clusterDetails: ClusterDetails,
  ): Promise<KubernetesCredential> {
    this.logger.debug(`VEECODE: Getting credentials for cluster: ${clusterDetails.name}`);
    
    const { secretName, source } = this.getTokenSource(clusterDetails.authMetadata ?? {});
    
    // If no secretName, use default (inherited) ServiceAccountStrategy behavior
    if (!secretName) {
      this.logger.debug("VEECODE: No secretName found, using default (inherited) ServiceAccountStrategy behavior");
      return super.getCredential(clusterDetails);
    }
    
    // Use custom VeecodeCustomAuthStrategy behavior
    this.logger.debug("VEECODE: Getting credentials using custom VeecodeCustomAuthStrategy behavior");
    let token: string = "";
    
    // read namespace and tokenName from authMetadata (supporting both prefixed and unprefixed)
    const namespace = this.getAuthMetadataValue(clusterDetails.authMetadata ?? {}, 'kubernetes-secret-namespace')
      || this.getAuthMetadataValue(clusterDetails.authMetadata ?? {}, 'namespace', 'default')
      || 'default';
    const tokenName = this.getAuthMetadataValue(clusterDetails.authMetadata ?? {}, 'kubernetes-token-name')
      || this.getAuthMetadataValue(clusterDetails.authMetadata ?? {}, 'tokenName', 'token')
      || 'token';
    
    switch (source) {
      case 'secret':
        // test if fetchSecretWithRawHttps was passed to constructor
        if (this.fetchSecretWithRawHttps) {
          token = await this.getTokenFromSecretWithRawHttps(secretName, namespace, tokenName);
        } else {
          token = await this.getTokenFromSecret(secretName, namespace, tokenName);
        }
        break;
      case 'env':
        token = this.getTokenFromEnv(secretName);
        break;
      case 'file':
        token = await this.getTokenFromFile(secretName);
        break;
      default:
        this.logger.debug("VEECODE: Source ${source} not supported (must be secret, env or file). Getting credentials using default (inherited) ServiceAccountStrategy behavior");
        return super.getCredential(clusterDetails);
    }

    return {
      type: 'bearer token',
      token: token,
    };
  }

  async getTokenFromSecret(secretName: string, namespace: string, tokenName: string): Promise<string> {
    // secretName is the name of the secret
    // namespace is the namespace of the secret
    // return the token from the secret
    try {
      this.logger.debug(`VEECODE: Fetching secret ${secretName} from namespace ${namespace}, looking for field '${tokenName}'`);
      
      const kc = new KubeConfig();
      // Explicitly handle KUBECONFIG environment variable
      if (process.env.KUBERNETES_SERVICE_HOST) {
        this.logger.debug(
          'VEECODE: Detected in-cluster environment, using loadFromCluster()',
        );
        kc.loadFromCluster();
      } else if (process.env.KUBECONFIG) {
        this.logger.debug(`VEECODE: Loading kubeconfig from KUBECONFIG env var: ${process.env.KUBECONFIG}`);
        kc.loadFromFile(process.env.KUBECONFIG);
      } else {
        this.logger.debug(`VEECODE: Loading kubeconfig from default location`);
        kc.loadFromDefault();
      }
      const cluster = kc.getCurrentCluster();
      const user = kc.getCurrentUser();

      this.logger.debug('VEECODE: Current kube config used to fetch secret', {
        server: cluster?.server,
        skipTLSVerify: cluster?.skipTLSVerify,
        user: user?.name
      });
      if (!cluster) {
        throw new Error(
          'Secret cannot be fetched: Cluster not found in kubeconfig',
        );
      }
      const coreApi = kc.makeApiClient(CoreV1Api);
      this.logger.debug(`VEECODE: reading secret ${secretName} from namespace ${namespace}`);
      const response = await coreApi.readNamespacedSecret({
        name: secretName, 
        namespace: namespace
      });
      
      this.logger.debug(`VEECODE: Successfully retrieved secret ${secretName}`);
      
      // response.data is already the secret's data field (not a secret object)
      const tokenData = response.data as { [key: string]: string } | undefined;
      
      if (!tokenData) {
        this.logger.error(`VEECODE: Secret ${secretName} has no data`);
        throw new Error(`Secret ${secretName}/${namespace} has no data`);
      }
      
      if (!tokenData[tokenName]) {
        const availableFields = Object.keys(tokenData).join(', ');
        this.logger.error(`VEECODE: Secret ${secretName} missing field '${tokenName}'. Available fields: ${availableFields}`);
        throw new Error(`Secret ${secretName}/${namespace} missing field '${tokenName}'. Available: ${availableFields}`);
      }
      
      // Kubernetes stores data as base64, decode to get the actual token (JWT)
      const decodedToken = Buffer.from(tokenData[tokenName], 'base64').toString('utf-8');
      this.logger.debug(`VEECODE: Successfully decoded token from secret ${secretName}`);
      return decodedToken;

      // returns secret encoded because this is how we need it
      // return tokenData[tokenName];
    } catch (error: any) {
      // If it's an error we already formatted, just re-throw it
      if (error.message?.startsWith('Secret ')) {
        throw error;
      }
      
      // Otherwise, it's a Kubernetes API error
      const reason = describeError(error);
      this.logger.error(`VEECODE: Kubernetes API error fetching secret ${secretName} from namespace ${namespace}:`, {
        message: reason,
        code: error?.code,
      });
      
      throw new Error(`Failed to fetch Kubernetes secret ${secretName}/${namespace}: ${reason}`);
    }
  }

  async getTokenFromSecretWithRawHttps(secretName: string, namespace: string, tokenName: string): Promise<string> {
    try {
      this.logger.debug(`VEECODE: Fetching secret WITH RAW HTTPS ${secretName} from namespace ${namespace}, looking for field '${tokenName}'`);
      
      // Debug OpenSSL and Node.js versions
      this.logger.debug('VEECODE: Environment info', {
        nodeVersion: process.version,
        opensslVersion: process.versions.openssl,
        platform: process.platform,
        arch: process.arch,
      });
      
      const kc = new KubeConfig();
      // Explicitly handle KUBECONFIG environment variable
      if (process.env.KUBERNETES_SERVICE_HOST) {
        this.logger.debug(
          'VEECODE: Detected in-cluster environment, using loadFromCluster()',
        );
        kc.loadFromCluster();
      } else if (process.env.KUBECONFIG) {
        this.logger.debug(`VEECODE: Loading kubeconfig from KUBECONFIG env var: ${process.env.KUBECONFIG}`);
        kc.loadFromFile(process.env.KUBECONFIG);
      } else {
        this.logger.debug(`VEECODE: Loading kubeconfig from default location`);
        kc.loadFromDefault();
      }
      const cluster = kc.getCurrentCluster();
      const user = kc.getCurrentUser();

      this.logger.debug('VEECODE: Current kube config used to fetch secret', {
        server: cluster?.server,
        skipTLSVerify: cluster?.skipTLSVerify,
        user: user?.name
      });

      if (!cluster || !user) {
        throw new Error('Secret cannot be fetched: Cluster or user not found in kubeconfig');
      }
      const url = new URL(cluster.server);
      url.pathname = `${url.pathname.replace(
        /\/+$/,
        '',
      )}/api/v1/namespaces/${encodeURIComponent(
        namespace,
      )}/secrets/${encodeURIComponent(secretName)}`;
      // Like kubectl, take only the address and the path of the server
      url.search = '';
      url.hash = '';
      // Override hostname for local development
      if (url.hostname === '0.0.0.0') {
        url.hostname = 'localhost';
      }
      const requestOptions: https.RequestOptions = {
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
        // Like kubectl, trust an authority of the kubeconfig that is not a root
        allowPartialTrustChain: true,
      };
      // Adds the credentials, the authority, the server name and the proxy of the kubeconfig
      await kc.applyToHTTPSOptions(requestOptions);
      this.logger.debug(
        `VEECODE: Direct HTTPS request to Kubernetes API ${url.host}${url.pathname}`,
      );
      const secretJson = await new Promise<any>((resolve, reject) => {
        const req = https.request(url, requestOptions, res => {
          let body = '';
          res.on('data', chunk => {
            body += chunk;
          });
          res.on('end', () => {
            if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
              try {
                const parsed = JSON.parse(body);
                resolve(parsed);
              } catch (e: any) {
                reject(e);
              }
            } else {
              reject({ code: res.statusCode, body });
            }
          });
        });
        
        req.on('error', (err: NodeJS.ErrnoException) => {
          const refused = (req.socket as any)?.authorizationError;
          if (refused && refused === err.code) {
            this.logger.error(
              `VEECODE: The certificate of ${url.host} was refused (${refused}). The kubeconfig cluster fields certificate-authority, tls-server-name and insecure-skip-tls-verify define the verification`,
            );
          }
          reject(err);
        });
        req.end();
      });

      this.logger.debug(
        `VEECODE: Successfully retrieved secret ${secretName} via direct HTTPS`,
      );

      const data = secretJson?.data as { [key: string]: string } | undefined;
      if (!data) {
        this.logger.error(`VEECODE: Secret ${secretName} has no data`);
        throw new Error(`Secret ${secretName}/${namespace} has no data`);
      }
      if (!data[tokenName]) {
        const availableFields = Object.keys(data).join(', ');
        this.logger.error(
          `VEECODE: Secret ${secretName} missing field '${tokenName}'. Available fields: ${availableFields}`,
        );
        throw new Error(
          `Secret ${secretName}/${namespace} missing field '${tokenName}'. Available: ${availableFields}`,
        );
      }
      const decodedToken = Buffer.from(
        data[tokenName],
        'base64',
      ).toString('utf-8');

      this.logger.debug(
        `VEECODE: Successfully decoded token from secret ${secretName}`,
      );

      return decodedToken;

    } catch (error: any) {
      // If it's an error we already formatted, just re-throw it
      if (error.message?.startsWith('Secret ')) {
        throw error;
      }
      
      // Otherwise, it's a Kubernetes API error
      const reason = describeError(error);
      this.logger.error(`VEECODE: Kubernetes API error fetching secret ${secretName} from namespace ${namespace}:`, {
        message: reason,
        code: error?.code,
      });
      
      throw new Error(`Failed to fetch Kubernetes secret ${secretName}/${namespace}: ${reason}`);
    }
  }

  async getTokenFromFile(secretName: string): Promise<string> {
    // secretName is the path to the file
    const token = await fs.readFile(secretName, 'utf-8');
    // Trim whitespace/newlines that might be in the file
    return token.trim();
  }
  
  getTokenFromEnv(secretName: string): string {
    return process.env[secretName] ?? '';
  }

  public presentAuthMetadata(authMetadata: AuthMetadata): AuthMetadata {
    // Return the authMetadata as-is since we're using the secret-token from it
    // this.logger.debug(`VEECODE: Presenting auth metadata for cluster: ${JSON.stringify(authMetadata)}`);
    return super.presentAuthMetadata(authMetadata);
  }

  /**
   * Inside a cluster, the Kubernetes backend replaces the url of a serviceAccount cluster that has
   * no serviceAccountToken with the address of its own cluster. The placeholder keeps the url. It is
   * set here because the backend validates the authMetadata of each cluster of app-config once,
   * before the first request, and uses the same object in all of them.
   */
  public validateCluster(authMetadata: AuthMetadata = {}): Error[] {
    const { secretName, source } = this.getTokenSource(authMetadata);
    if (secretName && TOKEN_SOURCES.includes(source)) {
      authMetadata.serviceAccountToken ||= TOKEN_PLACEHOLDER;
    }
    return super.validateCluster();
  }
}
