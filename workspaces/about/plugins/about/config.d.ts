export interface Config {
  about?: {
    /**
     * Address of a JSON document whose `version` field has the latest version
     * of the portal. The browser reads it when somebody opens the About page.
     * Without it, the page does not look for a newer version.
     * @visibility frontend
     */
    latestVersionUrl?: string;
    /**
     * Support tab of the About page.
     * @deepVisibility frontend
     */
    support?: {
      /**
       * Contacts of the Support tab, in this order. An empty list removes the
       * tab. The default is the contacts of VeeCode.
       */
      items?: Array<{
        title: string;
        description?: string;
        /** Address that the item opens, such as https:// or mailto:. */
        url: string;
        /**
         * Name of an icon that the portal registers, such as email, chat, docs
         * or help. The default is help.
         */
        icon?: string;
      }>;
    };
  };
}
