---
'@veecode-platform/backstage-plugin-kong-service-manager': patch
---

The Kong tab mentions promotion to code only when the backend can promote: `kong.promotion.enabled` is on and `helm` is
available. For an entity that cannot be promoted, the reason names the missing `gitlab.com/project-slug` annotation and
says that promotion supports GitLab only.

The sentence about promotion moved from the translation key `homepage.intro` to `homepage.introPromotion`. If you override
`homepage.intro`, remove that sentence from your text.
