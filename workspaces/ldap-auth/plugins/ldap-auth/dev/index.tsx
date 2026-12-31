/* eslint-disable no-console -- o pacote não tinha configuração de eslint antes do bump; violação anterior ao bump, só agora verificada */
import { createDevApp } from '@backstage/dev-utils';
import { LdapAuthFrontendPage, ldapAuthFrontendPlugin } from '../src/legacy';
import { IdentityApi } from '@backstage/core-plugin-api';

createDevApp()
    .registerPlugin(ldapAuthFrontendPlugin)
    .addPage({
        element: (
            <LdapAuthFrontendPage
                provider="ldap"
                options={{
                    helperTextUsername:
                        "Usually it's  the first letter of your name followed by the surname, e.g. Dario Rossi 👉 drossi",
                }}
                onSignInSuccess={function (_identityApi: IdentityApi): void {
                    console.log('LoggedIn');
                }}
             />
        ),
        title: 'Root Page',
        path: '/backstage-plugin-ldap',
    })
    .render();
