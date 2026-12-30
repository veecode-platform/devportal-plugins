import type {
    BackstageSignInResult,
    BackstageIdentityResponse,
    LDAPUser,
    AuthHandler,
} from './types';

import { ProfileInfo } from '@backstage/core-plugin-api';
import {
    AuthResolverContext,
    SignInResolver,
} from '@backstage/plugin-auth-node';

import { parseJwtPayload } from './jwt';

export function prepareBackstageIdentityResponse(
    result: BackstageSignInResult
): BackstageIdentityResponse {
    const { sub, ent } = parseJwtPayload(result.token);

    return {
        ...result,
        // The auth backend leaves the ownership refs out of the token by default.
        identity: result.identity ?? {
            type: 'user',
            userEntityRef: sub,
            ownershipEntityRefs: ent || [],
        },
    };
}

export const defaultSigninResolver: SignInResolver<LDAPUser> = async (
    { result },
    ctx: AuthResolverContext
): Promise<BackstageSignInResult> => {
    const backstageIdentity: BackstageSignInResult =
        await ctx.signInWithCatalogUser({
            entityRef: result.uid as string,
        });

    return backstageIdentity;
};

export const defaultAuthHandler: AuthHandler<LDAPUser> = async (
    { uid }: LDAPUser,
    ctx: AuthResolverContext
): Promise<{ profile: ProfileInfo }> => {
    const backstageUserData = await ctx.findCatalogUser({
        entityRef: uid as string,
    });
    return { profile: backstageUserData?.entity?.spec?.profile as ProfileInfo };
};
