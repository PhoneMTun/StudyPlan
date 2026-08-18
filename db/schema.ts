import { sql } from 'drizzle-orm';
import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const answers = sqliteTable('answers', {
  userId: text('user_id').notNull(),
  sectionId: text('section_id').notNull(),
  questionId: text('question_id').notNull(),
  content: text('content').notNull().default(''),
  updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [primaryKey({ columns: [table.userId, table.sectionId, table.questionId] })]);

export const progress = sqliteTable('progress', {
  userId: text('user_id').notNull(),
  questionId: text('question_id').notNull(),
  status: text('status').notNull().default('not-started'),
  starred: integer('starred').notNull().default(0),
}, (table) => [primaryKey({ columns: [table.userId, table.questionId] })]);

export const notes = sqliteTable('notes', {
  userId: text('user_id').notNull(),
  questionId: text('question_id').notNull(),
  content: text('content').notNull().default(''),
  updatedAt: text('updated_at').notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [primaryKey({ columns: [table.userId, table.questionId] })]);

export const answerHistory = sqliteTable('answer_history', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: text('user_id').notNull(),
  sectionId: text('section_id').notNull(),
  questionId: text('question_id').notNull(),
  content: text('content').notNull(),
  savedAt: text('saved_at').notNull().default(sql`CURRENT_TIMESTAMP`),
}, (table) => [index('idx_answer_history_lookup').on(table.userId, table.sectionId, table.questionId, table.savedAt)]);
