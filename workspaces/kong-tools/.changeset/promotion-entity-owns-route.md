---
'@veecode-platform/backstage-plugin-kong-service-manager-backend': patch
---

Promote, edit in code, remove from code and their previews check that the entity in the request owns the route: its
`kong-manager/service-name` annotation names the Kong service, its `kong-manager/instance` annotation lists the instance
when present, and the route belongs to the service. The Kong tab already sends matching values.

A script that calls these endpoints must send the entity that declares the service, and the service name exactly as in the
annotation.
