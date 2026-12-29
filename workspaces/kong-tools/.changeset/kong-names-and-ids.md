---
'@veecode-platform/backstage-plugin-kong-service-manager-backend': patch
---

The backend answers 400 to a request whose service, route or plugin is not a Kong name or id. Names with dots, such as
`orders.v1`, work as before. Nothing to configure.
