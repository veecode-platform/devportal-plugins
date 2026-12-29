# vertigo-platform-plugin-vertigo-theme

## 0.1.4

### Patch Changes

- The empty screens (APIs, Docs, Self-Service and others) no longer show the illustration in Red Hat's colors: the text and the buttons are centered in its place.

## 0.1.3

### Patch Changes

- The catalog and API tables fit the page at 1440 px, with the favorite star visible: narrower side padding in dense tables, no reserved space for the hidden sort arrow, and long links in descriptions break.

## 0.1.2

### Patch Changes

- Pages longer than the window scroll again on the 4.x shell: `BackstageSidebarPage` is the scroll container, as in the Red Hat theme (the image pins `html` and `#root` to the window height). Table names no longer break in the middle of a word, and contained buttons keep their look when a late MUI v4 reset is injected (APIs page, "Register Existing API").

## 0.1.1

### Patch Changes

- Hide the menu scrollbar so the sidebar stops widening when the menu overflows (Chrome 121+).
