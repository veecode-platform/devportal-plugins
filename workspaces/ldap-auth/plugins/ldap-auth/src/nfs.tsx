import {
    createFrontendModule,
    type FrontendModule,
} from '@backstage/frontend-plugin-api';
import {
    SignInPageBlueprint,
    type SignInPageProps,
} from '@backstage/plugin-app-react';

// Sem nome de propósito: substitui a página de entrada do app (sign-in-page:app). Com nome próprio haveria duas, e o app
// aceita uma só: com as duas ligadas ele não abre, e com a outra desligada o Backstage 1.54 pode abrir o portal sem pedir
// login (ele olha só a primeira da lista, mesmo desligada).
const ldapSignInPage = SignInPageBlueprint.make({
    params: {
        loader: async () => {
            const { LdapSignInPage } = await import('./components');
            return (props: SignInPageProps) => (
                <LdapSignInPage {...props} provider="ldap" />
            );
        },
    },
});

/**
 * Página de entrada LDAP no front-end novo (NFS). É um módulo do plugin `app`, e não um plugin: a página de entrada do app
 * só aceita extensões dele.
 */
const ldapSignInModule: FrontendModule = createFrontendModule({
    pluginId: 'app',
    extensions: [ldapSignInPage],
});

export default ldapSignInModule;
