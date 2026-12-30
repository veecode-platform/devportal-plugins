import { prepareBackstageIdentityResponse } from './auth';

const tokenOf = (claims: object) =>
    ['{}', JSON.stringify(claims), 'signature']
        .map(part => Buffer.from(part).toString('base64url'))
        .join('.');

describe('prepareBackstageIdentityResponse', () => {
    const sub = 'user:default/jane';

    it('returns the ownership refs of the sign-in when the token omits them', () => {
        const identity = {
            type: 'user' as const,
            userEntityRef: sub,
            ownershipEntityRefs: [sub, 'group:default/team-a'],
        };
        expect(
            prepareBackstageIdentityResponse({
                token: tokenOf({ sub }),
                identity,
            }).identity
        ).toEqual(identity);
    });

    it('reads the ownership refs from the token of a resolver that returns only a token', () => {
        expect(
            prepareBackstageIdentityResponse({
                token: tokenOf({ sub, ent: ['group:default/team-a'] }),
            }).identity
        ).toEqual({
            type: 'user',
            userEntityRef: sub,
            ownershipEntityRefs: ['group:default/team-a'],
        });
    });
});
