export interface Config {
  extensions?: {
    /**
     * Address of the two buttons that the marketplace shows when it has no
     * plugins to list. The default is the VeeCode DevPortal documentation.
     * @visibility frontend
     */
    documentationUrl?: string;
  };
}
