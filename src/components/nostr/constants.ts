// Tags and ids shared by every KintaGen Nostr message. Changing them breaks compatibility
// with messages already on the relays.
export const NOSTR_APP_TAG = 'kintagendemo-v0';
/** Operation tag of an access request (requester -> owner). */
export const NOSTR_SHARE_DATA_OP_TAG = `${NOSTR_APP_TAG}-datashare`;
/** Operation tag of a grant (owner -> requester), carries the re-encrypted CID. */
export const NOSTR_SHARING_DATA_OP_TAG = `${NOSTR_APP_TAG}-datasharing`;
/** Operation tag of a declined request (owner -> requester). Older app versions ignore it. */
export const NOSTR_DECLINE_DATA_OP_TAG = `${NOSTR_APP_TAG}-datadecline`;
export const FEEDBACK_GROUP_CHAT_ID = '3cf3df85c1ee58b712e7296c0d2ec66a68f9b9ccc846b63d2f830d974aa447cd';
