import { Storage } from '@ionic/storage';

// Create a new Storage instance. This will use IndexedDB by default.
export const storage = new Storage();

// Initialize the storage engine (IndexedDB), in the browser only: this module is also loaded
// when a page is rendered on the server, where there is no IndexedDB.
if (typeof window !== 'undefined') {
  storage.create();
}