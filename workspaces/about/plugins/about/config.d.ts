export interface Config {
  about?: {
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
