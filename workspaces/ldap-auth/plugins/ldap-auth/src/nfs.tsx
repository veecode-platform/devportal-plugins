import {
    createFrontendModule,
    type FrontendModule,
} from '@backstage/frontend-plugin-api';
import {
    SignInPageBlueprint,
    type SignInPageProps,
} from '@backstage/plugin-app-react';

// No name on purpose: it replaces the sign-in page of the app (sign-in-page:app). With its own name there would be two, and the
// app accepts only one: with both enabled it does not open, and with the other one disabled Backstage 1.54 may open the portal
// without asking for a login (it looks only at the first of the list, even if disabled).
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
 * LDAP sign-in page on the new frontend system (NFS). It is a module of the `app` plugin, not a plugin: the sign-in page of
 * the app accepts only its own extensions.
 */
const ldapSignInModule: FrontendModule = createFrontendModule({
    pluginId: 'app',
    extensions: [ldapSignInPage],
});

export default ldapSignInModule;
