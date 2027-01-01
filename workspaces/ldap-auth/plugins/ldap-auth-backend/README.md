# @veecode-platform/backstage-plugin-ldap-auth-backend

> LDAP Authentication backend for [Backstage](https://backstage.io/)

This package provides LDAP authentication capabilities for your Backstage instance using the new backend system.

## About This Plugin

This is a **maintained fork** of the original [`@immobiliarelabs/backstage-plugin-ldap-auth-backend`](https://github.com/immobiliare/backstage-plugin-ldap-auth), updated and adapted for:

- ✅ **Latest Backstage releases** (v1.45+)
- ✅ **New backend system** architecture
- ✅ **Latest auth APIs** (`@backstage/plugin-auth-node` v0.6+)
- ✅ **Modern authentication patterns**

### Credits

Original plugin created by the amazing team at [ImmobiliareLabs](https://github.com/immobiliare). We are grateful for their work and maintain this fork to ensure compatibility with the latest Backstage releases.

📚 **[Original Plugin Documentation](https://github.com/immobiliare/backstage-plugin-ldap-auth)**

## Features

- **Customizable Authentication**: Inject custom authentication logic and response marshaling
- **Scalable**: Works with in-memory or PostgreSQL-based token storage for multi-instance deployments
- **Custom JWT Token Management**: Built-in token validation and invalidation
- **Custom Endpoints**: `/refresh` and `/logout` routes for token management
- **Session Management**: Automatic token refresh and expiry handling

## Prerequisites

This plugin works in conjunction with:

- **[@backstage/plugin-catalog-backend-module-ldap](https://www.npmjs.com/package/@backstage/plugin-catalog-backend-module-ldap)** - Syncs LDAP users/groups with Backstage catalog
- **[@veecode-platform/backstage-plugin-ldap-auth](../ldap-auth)** - Frontend login page and token management

## Table of Contents

- [@veecode-platform/backstage-plugin-ldap-auth-backend](#veecode-platformbackstage-plugin-ldap-auth-backend)
  - [About This Plugin](#about-this-plugin)
    - [Credits](#credits)
  - [Features](#features)
  - [Prerequisites](#prerequisites)
  - [Table of Contents](#table-of-contents)
  - [Installation](#installation)
  - [Configuration](#configuration)
    - [LDAP Connection](#ldap-connection)
    - [Session Cookie](#session-cookie)
    - [Catalog Users](#catalog-users)
    - [Backend Registration](#backend-registration)
    - [Token Storage (Optional)](#token-storage-optional)
  - [Custom LDAP Logic](#custom-ldap-logic)
    - [Custom Authentication Function](#custom-authentication-function)
    - [Custom User Existence Check](#custom-user-existence-check)
  - [Testing](#testing)
    - [Login/Refresh Token](#loginrefresh-token)
    - [Refresh with Existing Token](#refresh-with-existing-token)
    - [Logout](#logout)
  - [Migration from Original Plugin](#migration-from-original-plugin)
  - [Support \& Contributing](#support--contributing)
  - [Thanks](#thanks)
  - [License](#license)

## Installation

Install both backend and frontend plugins:

```bash
# Backend plugin
yarn workspace backend add @veecode-platform/backstage-plugin-ldap-auth-backend

# Frontend plugin
yarn workspace app add @veecode-platform/backstage-plugin-ldap-auth

# LDAP catalog sync (if not already installed)
yarn workspace backend add @backstage/plugin-catalog-backend-module-ldap
```

## Configuration

### LDAP Connection

Add LDAP configuration to your `app-config.yaml`. The configuration format remains **unchanged** from the original plugin:

```yaml
auth:
  providers:
    ldap:
      # Environment-specific configuration (e.g., development, production)
      development:
        ldapAuthenticationOptions:
          userSearchBase: 'ou=People,dc=example,dc=com' # REQUIRED
          usernameAttribute: 'uid' # User unique identifier attribute
          
          # Admin credentials for user validation
          # If omitted, credential-less search will be attempted
          adminDn: 'cn=admin,dc=example,dc=com'
          adminPassword: '${LDAP_SECRET}'
          
          ldapOpts:
            url: '${LDAP_URL}' # e.g., 'ldaps://ldap.example.com:636'
            # Milliseconds for each LDAP operation. Without it, there is no limit.
            timeout: 10000
            tlsOptions:
              # Refuses a server whose certificate cannot be verified.
              rejectUnauthorized: true
              # Certificate of a private CA, in PEM format:
              # ca:
              #   $file: ./ldap-ca.crt
```

**Environment Variables:**

```bash
export LDAP_URL="ldaps://ldap.example.com:636"
export LDAP_SECRET="admin-password"
```

With an `ldap://` address, the sign-in is encrypted only when `ldapAuthenticationOptions.starttls` is `true`. Otherwise the passwords travel in plain text, which is acceptable only for a local test server.

> **Note:** This plugin uses [`ldap-authentication`](https://github.com/shaozi/ldap-authentication) for LDAP operations. The `ldapOpts` are passed to [`ldapjs`](https://github.com/ldapjs/node-ldapjs).

The plugin declares `adminPassword` as a secret in its configuration schema, so Backstage hides the value in the logs and in `backstage-cli config:print`. This works with the options directly under `ldap` and under an environment.

### Session Cookie

The session is kept in an `HttpOnly` cookie. Both settings are optional and go next to `ldapAuthenticationOptions` (under the environment, when you use one):

| Setting | Description | Default |
|---------|-------------|---------|
| `cookies.secure` | The browser sends the cookie only over `https` | `true` when `backend.baseUrl` starts with `https`, otherwise `false` |
| `cookies.field` | Name of the cookie | `backstage-token` |

Behind a proxy that ends TLS, `backend.baseUrl` is the `https` address that the browser uses, so the default is `true`. Set `cookies.secure: false` when `backend.baseUrl` starts with `https` and users also open the portal over plain `http`: without it, the browser drops the cookie there and asks for the password on every reload.

The cookie has no `SameSite` attribute, so the browser applies its own default.

### Catalog Users

The default resolvers sign in the `User` in the `default` namespace whose `metadata.name` equals the value of the `usernameAttribute` of the LDAP entry. Without `adminDn`, that attribute also builds the DN used to sign in.

To match users by another name, by an annotation or in another namespace, register your own `authHandler`, `signIn` resolver and `checkUserExists` through `ldapAuthExtensionPoint`. At sign-in, `authHandler` and the `signIn` resolver receive the value of `usernameAttribute` as `uid`. When a session is restored or refreshed, all three receive the name of the catalog entity instead, so they must accept both. The `signIn` resolver must then return the entity of the session: with any other one, the session is refused.

### Backend Registration

Register the LDAP auth module in your backend. The **new backend system** makes this simple:

**`packages/backend/src/index.ts`**

```typescript
import { createBackend } from '@backstage/backend-defaults';

const backend = createBackend();

// ... other plugins

// Auth backend is required
backend.add(import('@backstage/plugin-auth-backend'));

// Add LDAP auth module
backend.add(import('@veecode-platform/backstage-plugin-ldap-auth-backend'));

// ... other plugins

backend.start();
```

That's it! The plugin automatically:

- Registers `/api/auth/ldap/refresh` endpoint (login & token refresh)
- Registers `/api/auth/ldap/logout` endpoint (invalidate token)
- Uses in-memory token storage by default
- Accepts a session cookie only when the auth backend signed it, its token has not expired, and the session has not been logged out or refreshed since

The cookie can hold any user token that the portal issued, whichever provider signed the user in, while that user exists in LDAP. Password login does not depend on the cookie: an invalid or expired cookie is ignored when a username and password are sent.

### Calling `ldap.create` yourself

When you create the provider with `ldap.create()`, pass the auth service so the plugin can verify session cookies:

```typescript
import { coreServices } from '@backstage/backend-plugin-api';

// in registerInit, with `auth: coreServices.auth` and
// `tokenValidator: tokenValidatorRef` listed in deps
providers.registerProvider({
  providerId: 'ldap',
  factory: ldap.create({
    auth,
    tokenValidator,
    // ...your other options
  }),
});
```

Without `auth`, password login still works, session cookies are refused, and the log warns at startup. `tokenValidatorRef` is exported by this package and gives the validator described below. Without `tokenValidator`, a logout clears the cookie of the browser and records nothing.

### Token Storage (Optional)

The list of ended sessions lives in the database of the auth plugin, in the table `ldap_ended_sessions`, which the plugin creates. Every replica reads the same list, and a restart keeps it. There is nothing to configure.

To keep the list somewhere else, pass your own validator. This example writes it to another PostgreSQL table:

```typescript
import { createBackend } from '@backstage/backend-defaults';
import { tokenValidatorFactory, JWTTokenValidator } from '@veecode-platform/backstage-plugin-ldap-auth-backend';
import Keyv from 'keyv';

const backend = createBackend();

// ... other plugins


backend.add(import('@backstage/plugin-auth-backend'));
backend.add(import('@veecode-platform/backstage-plugin-ldap-auth-backend'));

// Add PostgreSQL token storage
backend.add(
  tokenValidatorFactory({
    createTokenValidator: (config) => {
      const dbUrl = config.getString('backend.database.connection.url');
      return new JWTTokenValidator(
        new Keyv(dbUrl, { table: 'ldap_tokens' })
      );
    },
  })
);

backend.start();
```

## Custom LDAP Logic

You can customize the authentication flow and user validation logic using backend modules. `ldapAuth.set` replaces everything set before, so pass all your resolvers in one call.

### Custom Authentication Function

Wrap the default authentication, which binds to the LDAP server with the username and the password that the user typed. This example accepts a username in upper or lower case:

```typescript
import { createBackendModule } from '@backstage/backend-plugin-api';
import {
  defaultLDAPAuthentication,
  ldapAuthExtensionPoint,
} from '@veecode-platform/backstage-plugin-ldap-auth-backend';

export default createBackendModule({
  pluginId: 'auth',
  moduleId: 'ldap-custom',
  register(reg) {
    reg.registerInit({
      deps: {
        ldapAuth: ldapAuthExtensionPoint,
      },
      async init({ ldapAuth }) {
        ldapAuth.set({
          resolvers: {
            async ldapAuthentication(
              username,
              password,
              ldapOptions,
              authFunction
            ) {
              // Throws when the LDAP server refuses the username or the password
              return defaultLDAPAuthentication(
                username.toLowerCase(),
                password,
                ldapOptions,
                authFunction
              );
            },
          },
        });
      },
    });
  },
});
```

Then register it in `backend/src/index.ts`:

```typescript
backend.add(import('./modules/ldap-custom'));
```

### Custom User Existence Check

Wrap the check that the user still exists in LDAP, which runs when a session is restored or refreshed, and not at sign-in. This example also refuses usernames that start with `svc-`; for the sign-in, put the same rule in `ldapAuthentication`:

```typescript
import { createBackendModule } from '@backstage/backend-plugin-api';
import {
  defaultCheckUserExists,
  ldapAuthExtensionPoint,
} from '@veecode-platform/backstage-plugin-ldap-auth-backend';

export default createBackendModule({
  pluginId: 'auth',
  moduleId: 'ldap-custom',
  register(reg) {
    reg.registerInit({
      deps: {
        ldapAuth: ldapAuthExtensionPoint,
      },
      async init({ ldapAuth }) {
        ldapAuth.set({
          resolvers: {
            async checkUserExists(
              ldapAuthOptions,
              searchFunction
            ) {
              if (ldapAuthOptions.username?.startsWith('svc-')) {
                return false;
              }
              return defaultCheckUserExists(ldapAuthOptions, searchFunction);
            },
          },
        });
      },
    });
  },
});
```

## Testing

You can test the LDAP authentication endpoints directly:

### Login/Refresh Token

```bash
curl -X POST http://localhost:7007/api/auth/ldap/refresh \
  -H "Content-Type: application/json" \
  -d '{
    "username": "your-ldap-username",
    "password": "your-ldap-password"
  }' \
  -c cookies.txt \
  -v
```

### Refresh with Existing Token

```bash
curl -X POST http://localhost:7007/api/auth/ldap/refresh \
  -H "Content-Type: application/json" \
  -b cookies.txt \
  -v
```

### Logout

```bash
curl -X POST http://localhost:7007/api/auth/ldap/logout \
  -b cookies.txt \
  -v
```

## Migration from Original Plugin

If you're migrating from `@immobiliarelabs/backstage-plugin-ldap-auth-backend`:

1. **Update package name** in `package.json`:

   ```diff
   - "@immobiliarelabs/backstage-plugin-ldap-auth-backend": "^4.3.1"
   + "@veecode-platform/backstage-plugin-ldap-auth-backend": "workspace:*"
   ```

2. **Update imports** in `backend/src/index.ts`:

   ```diff
   - backend.add(import('@immobiliarelabs/backstage-plugin-ldap-auth-backend'));
   + backend.add(import('@veecode-platform/backstage-plugin-ldap-auth-backend'));
   ```

3. **Configuration remains the same** - no changes needed in `app-config.yaml`

4. **New backend system** - the plugin now uses the modern Backstage backend architecture

## Support & Contributing

This is a community-maintained fork. For issues or questions:

- **This fork**: [GitHub Issues](https://github.com/veecode-platform/devportal-plugins/issues)
- **Original plugin**: [ImmobiliareLabs/backstage-plugin-ldap-auth](https://github.com/immobiliare/backstage-plugin-ldap-auth)

## Thanks

Original plugin created with ❤️ by the [ImmobiliareLabs](https://github.com/immobiliare) team.

Maintained and updated by [VeeCode Platform](https://github.com/veecode-platform).

---

## License

MIT License - see [LICENSE](LICENSE) for details.

Original work Copyright (c) ImmobiliareLabs  
Modified work Copyright (c) VeeCode Platform
