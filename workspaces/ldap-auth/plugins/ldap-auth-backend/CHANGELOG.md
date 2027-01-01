# Change Log

## 1.4.1

### Patch Changes

- Keep the record of ended LDAP sessions in the database of the auth plugin, so that every replica sees it and a restart does not lose it.

## 1.4.0

### Minor Changes

- The plugins run on Backstage 1.54.9 with the session checks of version 1.3.0: a session cookie that was changed, has expired, or belongs to a session that has ended is refused. The login page still shows a notice when the LDAP server refuses the username or the password.

  The sign-in response lists the groups of the user again. Since the auth backend stopped writing them in the token, the portal treated a user signed in through LDAP as the owner of nothing, and hid what only an owner sees.

  What to configure when you come from 1.1.x or 1.2.0:

  - If `backend.baseUrl` starts with `https` but users also open the portal over plain `http`, set `cookies.secure: false` next to `ldapAuthenticationOptions`.
  - If you create the provider yourself, pass `auth: coreServices.auth`. Without it, session cookies are refused.
  - For sessions longer than one hour, set `auth.backstageTokenExpiration`, up to 24 hours.

## 1.3.0

### Minor Changes

- c7f07f6: The session cookie is marked `Secure` when `backend.baseUrl` starts with `https`. A portal served over plain `http` keeps its cookie as it is, and a value set in `cookies.secure` always wins.

  If `backend.baseUrl` starts with `https` but users also open the portal over plain `http`, set `cookies.secure: false` next to `ldapAuthenticationOptions` (under the environment, when you use one). Otherwise those users type the password again on every reload.

- 60c5b43: The package exports `defaultLDAPAuthentication` and `defaultCheckUserExists`, so a custom resolver can add a rule and leave the LDAP work to the default. The README examples use them.

  The configuration example in the README verifies the certificate of the LDAP server and shows where to set a private CA.

- 5932be9: The portal restores a session from its cookie only when the auth backend issued the token in it, the token has not expired, and the session has not been logged out or refreshed since. Password login does not depend on the cookie: an invalid or expired cookie is ignored when a username and password are sent.

  If you create the provider yourself, with `ldap.create()` or `new ProviderLdapAuthProvider()`, pass `auth: coreServices.auth`. Without it, password login keeps working and session cookies are refused; `ldap.create()` also says so in the log at startup.

  A session ends when its token expires, also with a token validator created with `increaseTokenExpireMs`. For longer sessions, set `auth.backstageTokenExpiration`, which Backstage accepts up to 24 hours.

### Patch Changes

- df35bc7: The package has a configuration schema that declares `ldapAuthenticationOptions.adminPassword` as a secret. Backstage hides its value in the logs and in `backstage-cli config:print`. No other key is declared, so a configuration that works today stays valid.
- 6de0e45: - A restored session always belongs to the user of its cookie, including the kind and the namespace of the catalog entity.
  - Signing out ends a session at once, even one that started in the same second. A new sign-in in that same second ends at the next page reload. The browser cookie is cleared even when the end of the session cannot be recorded. The request fails and names the cause when the store of ended sessions does not answer. A token that the auth service cannot verify counts as signed out.
  - Without `adminDn` and `adminPassword`, the portal answers with an error when the user is no longer in the LDAP directory or the search fails, and the login form opens.
  - A custom token validator can refuse a session by answering `false`, as well as by throwing.

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [4.3.1](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v4.3.1-alpha.0...v4.3.1) (2024-10-18)

**Note:** Version bump only for package @immobiliarelabs/backstage-plugin-ldap-auth-backend

## [4.3.1-alpha.0](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v4.3.0...v4.3.1-alpha.0) (2024-10-18)

**Note:** Version bump only for package @immobiliarelabs/backstage-plugin-ldap-auth-backend

# [4.3.0](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v4.3.0-alpha.1...v4.3.0) (2024-07-23)

**Note:** Version bump only for package @immobiliarelabs/backstage-plugin-ldap-auth-backend

# [4.3.0-alpha.1](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v4.3.0-alpha.0...v4.3.0-alpha.1) (2024-07-23)

### Bug Fixes

- **backstage:** pluginPackage and pluginId ([1284e95](https://github.com/immobiliare/backstage-plugin-ldap-auth/commit/1284e9577924652f9c6c688a62b4d59ff09f7512))

# [4.3.0-alpha.0](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v4.2.0...v4.3.0-alpha.0) (2024-07-23)

### Bug Fixes

- Improve error message for no user details returned ([d28c7f4](https://github.com/immobiliare/backstage-plugin-ldap-auth/commit/d28c7f4606d9a85abf7a95bb339d3e019ed8f007)), closes [#700](https://github.com/immobiliare/backstage-plugin-ldap-auth/issues/700)
- tests ([4d2863c](https://github.com/immobiliare/backstage-plugin-ldap-auth/commit/4d2863c1845c593a790803153c3cdd80639f473a)), closes [#700](https://github.com/immobiliare/backstage-plugin-ldap-auth/issues/700)

### Features

- bump dependecies and remove deprecations ([918c021](https://github.com/immobiliare/backstage-plugin-ldap-auth/commit/918c02115a5f1c9e65b10a797a16775779420e90))

# [4.2.0](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v4.2.0-alpha.0...v4.2.0) (2024-03-26)

**Note:** Version bump only for package @immobiliarelabs/backstage-plugin-ldap-auth-backend

# [4.2.0-alpha.0](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v4.1.0...v4.2.0-alpha.0) (2024-03-25)

### Features

- upgrade auth backend ([e05c6b6](https://github.com/immobiliare/backstage-plugin-ldap-auth/commit/e05c6b605e060079dfb920289cc66ab4f55a3087))

# [4.1.0](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v4.1.0-alpha.1...v4.1.0) (2024-03-11)

**Note:** Version bump only for package @immobiliarelabs/backstage-plugin-ldap-auth-backend

# [4.1.0-alpha.1](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v4.1.0-alpha.0...v4.1.0-alpha.1) (2024-03-07)

### Features

- refactored code API and added docs ([98b384c](https://github.com/immobiliare/backstage-plugin-ldap-auth/commit/98b384c407adb0a70a8b954181d1a8be3e63184c))

# [4.1.0-alpha.0](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v4.0.0...v4.1.0-alpha.0) (2024-03-05)

### Features

- support for new backend system ([d711af4](https://github.com/immobiliare/backstage-plugin-ldap-auth/commit/d711af4ef7f5a95f9d53fbea8c5f67d0583fd0f3))

# [4.0.0](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v4.0.0-alpha.0...v4.0.0) (2023-09-22)

**Note:** Version bump only for package @immobiliarelabs/backstage-plugin-ldap-auth-backend

# [4.0.0-alpha.0](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v3.0.2-alpha.0...v4.0.0-alpha.0) (2023-09-22)

### Features

- upgrade auth packages ([75f673e](https://github.com/immobiliare/backstage-plugin-ldap-auth/commit/75f673ee408cc51b610dc6dd11862a2731490372))

### BREAKING CHANGES

- This upgrade breaks the types with all Backstage versions minor of 1.18

## [3.0.2-alpha.0](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v3.0.1...v3.0.2-alpha.0) (2023-04-18)

**Note:** Version bump only for package @immobiliarelabs/backstage-plugin-ldap-auth-backend

## [3.0.1](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v3.0.1-alpha.1...v3.0.1) (2023-03-10)

**Note:** Version bump only for package @immobiliarelabs/backstage-plugin-ldap-auth-backend

## [3.0.1-alpha.1](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v3.0.1-alpha.0...v3.0.1-alpha.1) (2023-03-10)

### Bug Fixes

- **backend:** authenticate function is undefined ([6a561d0](https://github.com/immobiliare/backstage-plugin-ldap-auth/commit/6a561d046b3bcba97ad84fd5a69a21c770bc55b9))

## [3.0.1-alpha.0](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v3.0.0...v3.0.1-alpha.0) (2023-03-08)

**Note:** Version bump only for package @immobiliarelabs/backstage-plugin-ldap-auth-backend

# [3.0.0](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v3.0.0-alpha.0...v3.0.0) (2023-01-16)

**Note:** Version bump only for package @immobiliarelabs/backstage-plugin-ldap-auth-backend

# [3.0.0-alpha.0](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v2.0.4...v3.0.0-alpha.0) (2023-01-13)

**Note:** Version bump only for package @immobiliarelabs/backstage-plugin-ldap-auth-backend

## [2.0.4](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v2.0.3...v2.0.4) (2022-12-07)

## [2.0.2-alpha.0](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v2.0.1...v2.0.2-alpha.0) (2022-11-29)

**Note:** Version bump only for package @immobiliarelabs/backstage-plugin-ldap-auth-backend

## [2.0.3](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v2.0.2...v2.0.3) (2022-12-07)

### Bug Fixes

- default cookie field ([60cdd39](https://github.com/immobiliare/backstage-plugin-ldap-auth/commit/60cdd39e7b6de63757e106dd61090152900d9868)), closes [#142](https://github.com/immobiliare/backstage-plugin-ldap-auth/issues/142)
- removes ?? for || ([2c30828](https://github.com/immobiliare/backstage-plugin-ldap-auth/commit/2c30828bb815c87f12b3a3471ff7bfa81454e878))

## [2.0.2](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v2.0.1...v2.0.2) (2022-11-29)

## [2.0.2-alpha.0](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v2.0.1...v2.0.2-alpha.0) (2022-11-29)

### Bug Fixes

- documentation typo ([ca575c0](https://github.com/immobiliare/backstage-plugin-ldap-auth/commit/ca575c0c1bc351c63a0f0c6d97695cc22ac968ed))

## [2.0.1](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v2.0.1-alpha.2...v2.0.1) (2022-11-23)

**Note:** Version bump only for package @immobiliarelabs/backstage-plugin-ldap-auth-backend

## [2.0.1-alpha.2](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v2.0.1-alpha.1...v2.0.1-alpha.2) (2022-11-23)

**Note:** Version bump only for package @immobiliarelabs/backstage-plugin-ldap-auth-backend

## [2.0.1-alpha.1](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v2.0.1-alpha.0...v2.0.1-alpha.1) (2022-11-22)

**Note:** Version bump only for package @immobiliarelabs/backstage-plugin-ldap-auth-backend

# [2.0.0](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v1.1.3...v2.0.0) (2022-11-22)

### Bug Fixes

- **ldap.ts:** default auth function signature ([9b7c25a](https://github.com/immobiliare/backstage-plugin-ldap-auth/commit/9b7c25a73d5eff55dce78f892f63e33c243dcd90))

### Features

- reworked options and injectables ([3ecc9cb](https://github.com/immobiliare/backstage-plugin-ldap-auth/commit/3ecc9cb7cb111a5ac24981ab7eb8879809ad860a))

### BREAKING CHANGES

- Structure and options

# [2.0.0-alpha.2](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v2.0.0-alpha.1...v2.0.0-alpha.2) (2022-11-21)

### Bug Fixes

- **ldap.ts:** default auth function signature ([3f2dd02](https://github.com/immobiliare/backstage-plugin-ldap-auth/commit/3f2dd0270dd1fd137d28a81101943d0014bf32bc))

# [2.0.0-alpha.1](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v2.0.0-alpha.0...v2.0.0-alpha.1) (2022-11-21)

**Note:** Version bump only for package @immobiliarelabs/backstage-plugin-ldap-auth-backend

# [2.0.0-alpha.0](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v1.1.2-alpha.0...v2.0.0-alpha.0) (2022-11-17)

### Features

- reworked options and injectables ([b6b1445](https://github.com/immobiliare/backstage-plugin-ldap-auth/commit/b6b144539827301a7c95d6547d0217a1fe3cc103))

### BREAKING CHANGES

- Structure and options

## [1.1.2-alpha.0](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v1.1.1...v1.1.2-alpha.0) (2022-10-28)

**Note:** Version bump only for package @immobiliarelabs/backstage-plugin-ldap-auth-backend

## [1.1.1](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v1.1.0...v1.1.1) (2022-10-03)

### Bug Fixes

- increase token expire ms ([1f92d24](https://github.com/immobiliare/backstage-plugin-ldap-auth/commit/1f92d2449fed2d630ac375670834c70f8862243e))

# [1.1.0](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v1.0.4...v1.1.0) (2022-09-30)

### Features

- added possibility to increase token expire time ([e7130d8](https://github.com/immobiliare/backstage-plugin-ldap-auth/commit/e7130d85bfa36c1ad17581e628bb57ab1dfd0f65))
- exports more utility functions ([3e00432](https://github.com/immobiliare/backstage-plugin-ldap-auth/commit/3e00432e1b11da04ff42f534a794fdce29a1db28))

## [1.0.4](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v1.0.4-alpha.2...v1.0.4) (2022-09-28)

**Note:** Version bump only for package @immobiliarelabs/backstage-plugin-ldap-auth-backend

## [1.0.4-alpha.2](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v1.0.4-alpha.1...v1.0.4-alpha.2) (2022-09-28)

**Note:** Version bump only for package @immobiliarelabs/backstage-plugin-ldap-auth-backend

## [1.0.4-alpha.1](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v1.0.3...v1.0.4-alpha.1) (2022-09-28)

### Bug Fixes

- packages/ldap-auth-backend/package.json to reduce vulnerabilities ([aab30fe](https://github.com/immobiliare/backstage-plugin-ldap-auth/commit/aab30fe30f5f2ba0269770b3476e64f7f299b60b))

## [1.0.3](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v1.0.2...v1.0.3) (2022-09-14)

### Bug Fixes

- set cookie paired with rejectUnauthorized ([bc020ec](https://github.com/immobiliare/backstage-plugin-ldap-auth/commit/bc020ecd3bd10b1e952d4aa43a55a2ac00e4dea9))

## [1.0.2](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v1.0.1...v1.0.2) (2022-09-05)

### Bug Fixes

- package.json repository field ([6dc00dd](https://github.com/immobiliare/backstage-plugin-ldap-auth/commit/6dc00dd26eb1d81c3ddc9b354faa7fedd21b49aa))

## [1.0.1](https://github.com/simonecorsi/backstage-plugin-ldap-auth/compare/v1.0.0...v1.0.1) (2022-09-05)

**Note:** Version bump only for package @immobiliarelabs/backstage-plugin-ldap-auth-backend

# [1.0.0](https://github.com/immobiliare/backstage-plugin-ldap-auth/compare/v1.0.0-alpha.1...v1.0.0) (2022-09-05)

**Note:** Version bump only for package @immobiliarelabs/backstage-plugin-ldap-auth-backend

# [1.0.0-alpha.1](https://github.com/immobiliare/backstage-ldap-auth/compare/v1.0.0-alpha.0...v1.0.0-alpha.1) (2022-08-26)

**Note:** Version bump only for package @immobiliarelabs/backstage-plugin-ldap-auth-backend
