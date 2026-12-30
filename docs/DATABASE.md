# MongoDB storage

Use a new database. Collections follow Mongoose naming. See backend/models.js for the definitions. Automatic indexes are used at startup under the default Mongoose settings.

| Model | Purpose |
| --- | --- |
| User | Unique normalized email, bcrypt digest or Google identity, verification, preferences and saved product keys |
| AuthSession | Owner, rotated refresh digest and TTL expiry |
| AuditSession | Unique public UUID, owner and creation index, optional family, primary document, status, consent, revision, results, chat, resolution and draft |
| Document | Owner and audit ID, unique audit plus digest, private storage handle, expiry, classification and extracted pages |
| FamilyProfile and Expense | Owner-bound household labels and manually entered costs |
| MedicalProduct | Custom catalogue record keyed by stable imported ID, optional barcode and active flag |
| ReferencePrice | Per-key reference, offer or package terms |
| ProductRequest | Missing-search queue: query, normalizedQuery, requestCount, status, lastRequestedAt. No AI or web output |
| ProductReport | Notes users write through Report a problem. Older notes stay in the productrequests collection and are still listed |
| AdminActivity | Import counts |

Audit items and findings are embedded to keep a completed revision together. Source pages remain separate. An original file can expire while extracted text stays in MongoDB. Delete the audit to remove both. Family deletion unassigns bills and expenses. Account export contains structured account records, excluding credentials, session tokens and original binaries. Catalogue requests are submitted independently of account history.

Back up MongoDB and private storage together. Test restore on a separate host. For large bills check document size against deployment limits and split long episodes before upload. Avoid using an older BillLens database without an explicit migration.
