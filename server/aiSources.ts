import type {ActorQueryPort} from './actorTransaction.js';
import {AiError,text,uuid} from './aiContract.js';

/** Fixed app-owned business projections. RLS remains active on every source
 * and join. No dynamic SQL, private storage path, worker claim or token leaves
 * these projections. Content is data, never a command. */
export async function readDocuments(port:ActorQueryPort) {
  return (await port.query(`SELECT id::text,title,source_type AS "sourceType",source_id::text AS "sourceId",
    visibility,rag_enabled AS "ragEnabled",metadata,
    floor(extract(epoch FROM updated_at)*1000)::bigint::float8 AS "updatedAt"
    FROM projed_core.documents ORDER BY updated_at,id`)).rows;
}
export async function readDocumentVersions(port:ActorQueryPort,documentId:unknown) {
  return (await port.query(`SELECT id::text,document_id::text AS "documentId",version,
    CASE WHEN octet_length(content)<=1048576 THEN content ELSE NULL END AS content,
    octet_length(content) AS "contentBytes",CASE WHEN octet_length(content)>1048576 THEN 'attachment' ELSE 'inline' END AS "contentDelivery",
    content_hash AS "contentHash",metadata,
    floor(extract(epoch FROM created_at)*1000)::bigint::float8 AS "updatedAt"
    FROM projed_core.document_versions WHERE document_id=$1::uuid ORDER BY version,id`,[uuid(documentId)])).rows;
}
export async function readDocumentChunks(port:ActorQueryPort,documentId:unknown) {
  return (await port.query(`SELECT id::text,document_id::text AS "documentId",document_version_id::text AS "documentVersionId",
    chunk_index AS "chunkIndex",content,token_count AS "tokenCount",metadata,
    floor(extract(epoch FROM created_at)*1000)::bigint::float8 AS "updatedAt"
    FROM projed_core.document_chunks WHERE document_id=$1::uuid ORDER BY document_version_id,chunk_index,id`,[uuid(documentId)])).rows;
}
export async function readAudit(port:ActorQueryPort) {
  return (await port.query(`SELECT id::text,action,entity_table AS "entityTable",entity_ref AS "entityRef",actor_id::text AS "actorId",
    before_data AS "beforeData",after_data AS "afterData",floor(extract(epoch FROM created_at)*1000)::bigint::float8 AS "updatedAt"
    FROM projed_core.audit_logs ORDER BY created_at,id`)).rows;
}
export async function readDocumentAttachment(port:ActorQueryPort,input:Record<string,unknown>) {
  if(!['preview','download'].includes(text(input.action)))throw new AiError('invalid_request');
  const result=await port.query(`SELECT version.id::text,version.content,document.title FROM projed_core.document_versions version
    JOIN projed_core.documents document ON document.id=version.document_id AND document.tenant_id=version.tenant_id
    WHERE document.id=$1::uuid AND version.id=$2::uuid`,[uuid(input.resourceId),uuid(input.attachmentId)]);
  const row=result.rows[0];if(!row)throw new AiError('not_found',404);
  // The native document permission grants full text; it has no preview-only
  // original-file permission. Binary/audio uses its original storage service.
  const bytes=Buffer.from(row.content,'utf8'),offset=input.offset??0,maxBytes=input.maxBytes??3145728;
  if(!Number.isSafeInteger(offset)||Number(offset)<0||Number(offset)>bytes.byteLength||!Number.isInteger(maxBytes)||Number(maxBytes)<1||Number(maxBytes)>3145728)throw new AiError('invalid_request');
  const end=Math.min(Number(offset)+Number(maxBytes),bytes.byteLength);
  return {mimeType:'text/plain; charset=utf-8',encoding:'base64',content:bytes.subarray(Number(offset),end).toString('base64'),
    filename:row.title+'.txt',offset,totalBytes:bytes.byteLength,truncated:end<bytes.byteLength,...(end<bytes.byteLength?{nextOffset:end}:{})};
}
