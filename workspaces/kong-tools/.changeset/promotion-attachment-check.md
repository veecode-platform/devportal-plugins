---
'@veecode-platform/backstage-plugin-kong-service-manager-backend': minor
---

Promoting an experimental plugin now requires a chart that attaches it: an entry in a `konghq.com/plugins` annotation, or
an `ExtensionRef` filter of an `HTTPRoute`. Preview and promote refuse a chart that renders the `KongPlugin` but attaches
it nowhere, and the experimental plugin stays on the route.

If your charts are attached from outside, or only with values that the deploy provides, set
`kong.promotion.requireAttachment: false` to promote as before.
