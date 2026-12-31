# @veecode-platform/backstage-plugin-ldap-auth

> LDAP Authentication frontend for [Backstage](https://backstage.io/)

This package provides a custom LDAP login page and client-side token management for your Backstage instance.

## About This Plugin

This is a **maintained fork** of the original [`@immobiliarelabs/backstage-plugin-ldap-auth`](https://github.com/immobiliare/backstage-plugin-ldap-auth), updated and adapted for:

- ✅ **Latest Backstage releases** (v1.45+)
- ✅ **Material-UI v5** (migrated from v4)
- ✅ **Modern React patterns** (hooks, functional components)
- ✅ **TypeScript 5.x** support

### Credits

Original plugin created by the amazing team at [ImmobiliareLabs](https://github.com/immobiliare). We are grateful for their work and maintain this fork to ensure compatibility with the latest Backstage releases.

📚 **[Original Plugin Documentation](https://github.com/immobiliare/backstage-plugin-ldap-auth)**

## Features

- **Custom Login Page**: Material-UI based LDAP authentication form
- **Token Management**: Automatic token refresh and session handling
- **Customizable UI**: Pass children components to customize the look and feel
- **Custom Validation**: Optional rules for the username and the password
- **Session Persistence**: Cookie-based session storage

## Prerequisites

This plugin works in conjunction with:

- **[@veecode-platform/backstage-plugin-ldap-auth-backend](../ldap-auth-backend)** - Backend authentication provider
- **[@backstage/plugin-catalog-backend-module-ldap](https://www.npmjs.com/package/@backstage/plugin-catalog-backend-module-ldap)** - Syncs LDAP users/groups with Backstage catalog

## Table of Contents

- [@veecode-platform/backstage-plugin-ldap-auth](#veecode-platformbackstage-plugin-ldap-auth)
  - [About This Plugin](#about-this-plugin)
    - [Credits](#credits)
  - [Features](#features)
  - [Prerequisites](#prerequisites)
  - [Table of Contents](#table-of-contents)
  - [Installation](#installation)
  - [Configuration](#configuration)
    - [Basic Setup](#basic-setup)
    - [Customization Options](#customization-options)
    - [Custom Children](#custom-children)
  - [New frontend system (NFS)](#new-frontend-system-nfs)
  - [Backend Configuration](#backend-configuration)
  - [Migration from Original Plugin](#migration-from-original-plugin)
  - [Support \& Contributing](#support--contributing)
  - [Thanks](#thanks)
  - [License](#license)

## Installation

Install both frontend and backend plugins:

```bash
# Frontend plugin
yarn workspace app add @veecode-platform/backstage-plugin-ldap-auth

# Backend plugin  
yarn workspace backend add @veecode-platform/backstage-plugin-ldap-auth-backend
```

## Configuration

### Basic Setup

Replace Backstage's default sign-in page with the LDAP login page in your app.

**`packages/app/src/App.tsx`**

```typescript
import { LdapAuthFrontendPage } from '@veecode-platform/backstage-plugin-ldap-auth/legacy';
import { createApp } from '@backstage/app-defaults';

const app = createApp({
  // ... other config
  components: {
    SignInPage: (props) => (
      <LdapAuthFrontendPage
        {...props}
        provider="ldap"
      />
    ),
  },
  // ... other config
});
```

> **Note:** This component handles both UI and authentication logic, including token management and API calls to the backend authentication routes.

### Customization Options

You can customize the login form with validation rules and helper text:

```typescript
const app = createApp({
  components: {
    SignInPage: (props) => (
      <LdapAuthFrontendPage
        {...props}
        provider="ldap"
        options={{
          // Custom labels
          usernameLabel: 'Employee ID',
          
          // Helper text
          helperTextUsername: "Enter your LDAP username (e.g., 'jsmith')",
          helperTextPassword: 'Enter your LDAP password',
          
          // Custom validation
          validateUsername: (username) => username.length >= 3,
          validatePassword: (password) => password.length >= 8,
        }}
      />
    ),
  },
});
```

**Available Options:**

| Option | Type | Description | Default |
|--------|------|-------------|---------|
| `usernameLabel` | `string` | Label for username field | `'LDAP Name'` |
| `helperTextUsername` | `string` | Helper text below username field | `undefined` |
| `helperTextPassword` | `string` | Helper text below password field | `undefined` |
| `validateUsername` | `(usr: string) => boolean` | Rule for the username | Not empty, spaces aside |
| `validatePassword` | `(pwd: string) => boolean` | Rule for the password | Not empty |

The form sends the username and the password exactly as typed, and the LDAP server decides whether they are valid. When a rule refuses a field, the form marks it and sends nothing.

### Custom Children

The login page accepts children components to customize the UI (e.g., logos, banners, footer):

```typescript
const app = createApp({
  components: {
    SignInPage: (props) => (
      <LdapAuthFrontendPage {...props} provider="ldap">
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <img src="/your-logo.png" alt="Logo" width={200} />
          <h2>Welcome to Our Portal</h2>
          <p>Please sign in with your LDAP credentials</p>
        </div>
      </LdapAuthFrontendPage>
    ),
  },
});
```

## New frontend system (NFS)

The package root has a default export: a module of the `app` plugin that replaces the
sign-in page of the app (`sign-in-page:app`) with the LDAP form. It uses the auth provider
`ldap` and needs no `app-config` for the frontend.

Enable a single plugin that replaces the sign-in page. Red Hat's `app-auth` plugin replaces
the same one; with both enabled, the last one loaded wins. Do not add a second sign-in page
under another name and turn one off: Backstage 1.54 may then open the portal without asking
for a login.

To set labels, help texts, or children, build your own `SignInPageBlueprint` extension
with the exported `LdapAuthFrontendPage`.

## Backend Configuration

Make sure to configure the backend plugin. See the [backend plugin documentation](../ldap-auth-backend) for details.

## Migration from Original Plugin

If you're migrating from `@immobiliarelabs/backstage-plugin-ldap-auth`:

1. **Update package name** in `package.json`:

   ```diff
   - "@immobiliarelabs/backstage-plugin-ldap-auth": "^4.3.1"
   + "@veecode-platform/backstage-plugin-ldap-auth": "workspace:*"
   ```

2. **Update imports** in `App.tsx`:

   ```diff
   - import { LdapAuthFrontendPage } from '@immobiliarelabs/backstage-plugin-ldap-auth';
   + import { LdapAuthFrontendPage } from '@veecode-platform/backstage-plugin-ldap-auth/legacy';
   ```

3. **Material-UI v5**: This fork uses MUI v5, which is already the standard in latest Backstage releases

4. **API remains the same** - no code changes needed beyond import updates

## Support & Contributing

This is a community-maintained fork. For issues or questions:

- **This fork**: [GitHub Issues](https://github.com/veecode-platform/devportal-plugins/issues)
- **Original plugin**: [ImmobiliareLabs/backstage-plugin-ldap-auth](https://github.com/immobiliare/backstage-plugin-ldap-auth)

## Thanks

Original plugin created with ❤️ by the [ImmobiliareLabs](https://github.com/immobiliare) team.

Maintained and updated by [VeeCode Platform](https://github.com/veecode-platform).

---

## License

MIT License - see [LICENSE](../ldap-auth-backend/LICENSE) for details.

Original work Copyright (c) ImmobiliareLabs  
Modified work Copyright (c) VeeCode Platform
