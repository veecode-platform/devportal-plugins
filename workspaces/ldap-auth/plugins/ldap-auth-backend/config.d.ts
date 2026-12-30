export interface Config {
  auth?: {
    providers?: {
      /**
       * Options of the LDAP sign-in provider. They stand directly under this key,
       * or under the name of an environment, such as `production`. One type
       * covers both: its key is `ldapAuthenticationOptions`, `cookies` or the
       * name of an environment.
       */
      ldap?: {
        [optionOrEnvironment: string]:
          | {
              /**
               * Password of the LDAP account in `adminDn`, which looks users up.
               * @visibility secret
               */
              adminPassword?: string;
              ldapAuthenticationOptions?: {
                /**
                 * Password of the LDAP account in `adminDn`, which looks users up.
                 * @visibility secret
                 */
                adminPassword?: string;
              };
            }
          | string
          | number
          | boolean;
      };
    };
  };
}
