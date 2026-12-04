import type { Client } from 'pg';
export interface SourceMigration { version: string; checksum: string; sql: string }
export function applySourceMigrations(client: Pick<Client, 'query'>, migrations: readonly SourceMigration[], ownerRole: string): Promise<void>;
