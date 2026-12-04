// init-database.js - Initialize database tables (async for PostgreSQL compatibility)
import { db } from './database-config.js';

export async function initializeDatabase() {
  console.log('🔧 Initializing database tables...');
  
  try {
    // Users table
    await db.run(`CREATE TABLE IF NOT EXISTS users (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      position TEXT DEFAULT '',
      department TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      profile_image TEXT DEFAULT '',
      is_admin INTEGER DEFAULT 0,
      created_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"}
    )`);

    // Invite codes
    await db.run(`CREATE TABLE IF NOT EXISTS invite_codes (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      code TEXT UNIQUE NOT NULL,
      created_by INTEGER NOT NULL,
      used_by INTEGER DEFAULT NULL,
      expires_at TEXT NOT NULL,
      created_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"}${db._isProduction ? '' : ',\n  FOREIGN KEY(created_by) REFERENCES users(id),\n  FOREIGN KEY(used_by) REFERENCES users(id)'}
    )`);

    // Pending users
    await db.run(`CREATE TABLE IF NOT EXISTS pending_users (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      position TEXT DEFAULT '',
      department TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      status TEXT DEFAULT 'pending',
      created_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"}
    )`);

    // Posts
    await db.run(`CREATE TABLE IF NOT EXISTS posts (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      user_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      created_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"}${db._isProduction ? '' : ',\n  FOREIGN KEY(user_id) REFERENCES users(id)'}
    )`);

    // Reactions
    await db.run(`CREATE TABLE IF NOT EXISTS reactions (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      post_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      type TEXT DEFAULT 'like',
      created_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"},
      UNIQUE(post_id, user_id)${db._isProduction ? '' : ',\n  FOREIGN KEY(post_id) REFERENCES posts(id),\n  FOREIGN KEY(user_id) REFERENCES users(id)'}
    )`);

    // Comments (for posts)
    await db.run(`CREATE TABLE IF NOT EXISTS comments (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      post_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      created_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"}${db._isProduction ? '' : ',\n  FOREIGN KEY(post_id) REFERENCES posts(id) ON DELETE CASCADE,\n  FOREIGN KEY(user_id) REFERENCES users(id)'}
    )`);

    // Messages
    await db.run(`CREATE TABLE IF NOT EXISTS messages (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      sender_id INTEGER NOT NULL,
      recipient_id INTEGER NOT NULL,
      text TEXT NOT NULL,
      created_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"}${db._isProduction ? '' : ',\n  FOREIGN KEY(sender_id) REFERENCES users(id),\n  FOREIGN KEY(recipient_id) REFERENCES users(id)'}
    )`);

    // Folders
    await db.run(`CREATE TABLE IF NOT EXISTS folders (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      name TEXT NOT NULL,
      parent_id INTEGER DEFAULT NULL,
      created_by INTEGER NOT NULL,
      is_company_folder INTEGER DEFAULT 0,
      created_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"}${db._isProduction ? '' : ',\n  FOREIGN KEY(parent_id) REFERENCES folders(id),\n  FOREIGN KEY(created_by) REFERENCES users(id)'}
    )`);
    
    // Add is_company_folder column if it doesn't exist
    try {
      await db.run(`ALTER TABLE folders ADD COLUMN is_company_folder INTEGER DEFAULT 0`);
      console.log('✅ Added is_company_folder column to folders table');
    } catch (error) {
      if (!/duplicate column|already exists/i.test(error.message)) throw error;
    }

    // Add sort_order column for folder drag-reordering
    try {
      await db.run(`ALTER TABLE folders ADD COLUMN sort_order INTEGER DEFAULT 0`);
      console.log('✅ Added sort_order column to folders table');
    } catch (error) {
      if (!/duplicate column|already exists/i.test(error.message)) throw error;
    }

    // Files
    await db.run(`CREATE TABLE IF NOT EXISTS files (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      filename TEXT NOT NULL,
      original_name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      mime_type TEXT,
      folder_id INTEGER DEFAULT NULL,
      uploaded_by INTEGER NOT NULL,
      owner_id INTEGER,
      created_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"}${db._isProduction ? '' : ',\n  FOREIGN KEY(folder_id) REFERENCES folders(id),\n  FOREIGN KEY(uploaded_by) REFERENCES users(id),\n  FOREIGN KEY(owner_id) REFERENCES users(id)'}
    )`);
    
    // File shares (for sharing files between users)
    await db.run(`CREATE TABLE IF NOT EXISTS file_shares (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      file_id INTEGER NOT NULL,
      shared_with_user_id INTEGER NOT NULL,
      permission TEXT DEFAULT 'view',
      shared_by INTEGER NOT NULL,
      created_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"},
      UNIQUE(file_id, shared_with_user_id)${db._isProduction ? '' : ',\n  FOREIGN KEY(file_id) REFERENCES files(id) ON DELETE CASCADE,\n  FOREIGN KEY(shared_with_user_id) REFERENCES users(id) ON DELETE CASCADE,\n  FOREIGN KEY(shared_by) REFERENCES users(id)'}
    )`);

    // User activity
    await db.run(`CREATE TABLE IF NOT EXISTS user_activity (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      user_id INTEGER NOT NULL,
      last_login ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"},
      messages_sent INTEGER DEFAULT 0,
      posts_created INTEGER DEFAULT 0,
      files_uploaded INTEGER DEFAULT 0${db._isProduction ? '' : ',\n  FOREIGN KEY(user_id) REFERENCES users(id)'}
    )`);

    // Customers
    await db.run(`CREATE TABLE IF NOT EXISTS customers (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      customer_number TEXT UNIQUE,
      company_name TEXT NOT NULL,
      contact_person TEXT,
      att_person TEXT,
      email TEXT,
      phone TEXT,
      address TEXT,
      postal_code TEXT,
      city TEXT,
      cvr_number TEXT,
      created_by INTEGER NOT NULL,
      created_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"}${db._isProduction ? '' : ',\n  FOREIGN KEY(created_by) REFERENCES users(id)'}
    )`);

    // Customer contacts
    await db.run(`CREATE TABLE IF NOT EXISTS customer_contacts (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      customer_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      title TEXT,
      email TEXT,
      phone TEXT,
      is_primary INTEGER DEFAULT 0,
      created_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"}${db._isProduction ? '' : ',\n  FOREIGN KEY(customer_id) REFERENCES customers(id) ON DELETE CASCADE'}
    )`);

    // Quotes
    await db.run(`CREATE TABLE IF NOT EXISTS quotes (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      quote_number TEXT,
      order_number TEXT NOT NULL,
      parent_order_id INTEGER DEFAULT NULL,
      sub_number INTEGER DEFAULT NULL,
      is_extra_work INTEGER DEFAULT 0,
      customer_id INTEGER NOT NULL,
      contact_person_id INTEGER,
      title TEXT NOT NULL,
      requisition_number TEXT,
      date ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"},
      valid_until TEXT,
      status TEXT DEFAULT 'draft',
      notes TEXT,
      terms TEXT,
      subtotal REAL DEFAULT 0,
      vat_rate REAL DEFAULT 25,
      vat_amount REAL DEFAULT 0,
      total REAL DEFAULT 0,
      created_by INTEGER NOT NULL,
      created_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"},
      sent_at ${db._isProduction ? 'TIMESTAMP' : 'TEXT'},
      accepted_at ${db._isProduction ? 'TIMESTAMP' : 'TEXT'}${db._isProduction ? '' : ',\n  FOREIGN KEY(customer_id) REFERENCES customers(id),\n  FOREIGN KEY(created_by) REFERENCES users(id),\n  FOREIGN KEY(parent_order_id) REFERENCES quotes(id)'}
    )`);

    // Quote lines
    await db.run(`CREATE TABLE IF NOT EXISTS quote_lines (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      quote_id INTEGER NOT NULL,
      description TEXT NOT NULL,
      quantity REAL NOT NULL,
      unit TEXT NOT NULL,
      unit_price REAL NOT NULL,
      discount_percent REAL DEFAULT 0,
      discount_amount REAL DEFAULT 0,
      line_total REAL NOT NULL,
      sort_order INTEGER DEFAULT 0${db._isProduction ? '' : ',\n  FOREIGN KEY(quote_id) REFERENCES quotes(id) ON DELETE CASCADE'}
    )`);

    // Quote attachments
    await db.run(`CREATE TABLE IF NOT EXISTS quote_attachments (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      quote_id INTEGER NOT NULL,
      filename TEXT NOT NULL,
      original_name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      uploaded_by INTEGER NOT NULL,
      created_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"}${db._isProduction ? '' : ',\n  FOREIGN KEY(quote_id) REFERENCES quotes(id) ON DELETE CASCADE,\n  FOREIGN KEY(uploaded_by) REFERENCES users(id)'}
    )`);

    // Invoices
    await db.run(`CREATE TABLE IF NOT EXISTS invoices (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      invoice_number TEXT UNIQUE NOT NULL,
      order_id INTEGER NOT NULL,
      full_order_number TEXT NOT NULL,
      invoice_date ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"},
      due_date TEXT,
      payment_terms TEXT DEFAULT 'Netto 14 dage',
      subtotal REAL DEFAULT 0,
      vat_rate REAL DEFAULT 25,
      vat_amount REAL DEFAULT 0,
      total REAL DEFAULT 0,
      notes TEXT,
      status TEXT DEFAULT 'draft',
      invoice_type TEXT DEFAULT 'final',
      credit_of INTEGER,
      created_by INTEGER NOT NULL,
      created_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"},
      sent_at ${db._isProduction ? 'TIMESTAMP' : 'TEXT'},
      paid_at ${db._isProduction ? 'TIMESTAMP' : 'TEXT'}${db._isProduction ? '' : ',\n  FOREIGN KEY(order_id) REFERENCES quotes(id),\n  FOREIGN KEY(created_by) REFERENCES users(id)'}
    )`);

    // Invoice lines
    await db.run(`CREATE TABLE IF NOT EXISTS invoice_lines (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      invoice_id INTEGER NOT NULL,
      description TEXT NOT NULL,
      quantity REAL NOT NULL,
      unit TEXT NOT NULL,
      unit_price REAL NOT NULL,
      discount_percent REAL DEFAULT 0,
      discount_amount REAL DEFAULT 0,
      line_total REAL NOT NULL,
      sort_order INTEGER DEFAULT 0${db._isProduction ? '' : ',\n  FOREIGN KEY(invoice_id) REFERENCES invoices(id) ON DELETE CASCADE'}
    )`);

    // v106.4j: fakturanummer-taeller (numre genbruges ALDRIG, heller ikke efter sletning)
    await db.run(`CREATE TABLE IF NOT EXISTS invoice_counter (
      name TEXT PRIMARY KEY,
      value INTEGER NOT NULL
    )`);
    await db.run(`
      INSERT INTO invoice_counter (name, value)
      SELECT 'invoice', COALESCE((SELECT MAX(CAST(invoice_number AS INTEGER)) FROM invoices), 4999) + 1
      WHERE NOT EXISTS (SELECT 1 FROM invoice_counter WHERE name = 'invoice')
    `);

    // Order expenses
    await db.run(`CREATE TABLE IF NOT EXISTS order_expenses (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      order_id INTEGER NOT NULL,
      description TEXT NOT NULL,
      amount REAL NOT NULL,
      expense_date ${db._isProduction ? 'DATE DEFAULT CURRENT_DATE' : "TEXT DEFAULT (date('now'))"},
      category TEXT,
      receipt_file TEXT,
      created_by INTEGER NOT NULL,
      created_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"}${db._isProduction ? '' : ',\n  FOREIGN KEY(order_id) REFERENCES quotes(id) ON DELETE CASCADE,\n  FOREIGN KEY(created_by) REFERENCES users(id)'}
    )`);

    // Order documents
    await db.run(`CREATE TABLE IF NOT EXISTS order_documents (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      order_id INTEGER NOT NULL,
      filename TEXT NOT NULL,
      original_name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      document_type TEXT,
      uploaded_by INTEGER NOT NULL,
      created_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"}${db._isProduction ? '' : ',\n  FOREIGN KEY(order_id) REFERENCES quotes(id) ON DELETE CASCADE,\n  FOREIGN KEY(uploaded_by) REFERENCES users(id)'}
    )`);

    // Order timeline
    await db.run(`CREATE TABLE IF NOT EXISTS order_timeline (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      order_id INTEGER NOT NULL,
      activity_type TEXT NOT NULL,
      description TEXT NOT NULL,
      user_id INTEGER NOT NULL,
      created_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"}${db._isProduction ? '' : ',\n  FOREIGN KEY(order_id) REFERENCES quotes(id) ON DELETE CASCADE,\n  FOREIGN KEY(user_id) REFERENCES users(id)'}
    )`);

    // Order notes
    await db.run(`CREATE TABLE IF NOT EXISTS order_notes (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      order_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      is_pinned INTEGER DEFAULT 0,
      created_by INTEGER NOT NULL,
      created_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"},
      updated_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"}${db._isProduction ? '' : ',\n  FOREIGN KEY(order_id) REFERENCES quotes(id) ON DELETE CASCADE,\n  FOREIGN KEY(created_by) REFERENCES users(id)'}
    )`);

    // Email accounts (IMAP/SMTP configurations per user)
    await db.run(`CREATE TABLE IF NOT EXISTS email_accounts (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      user_id INTEGER NOT NULL,
      email TEXT NOT NULL,
      display_name TEXT,
      imap_host TEXT NOT NULL,
      imap_port INTEGER DEFAULT 993,
      imap_username TEXT NOT NULL,
      imap_password TEXT NOT NULL,
      smtp_host TEXT NOT NULL,
      smtp_port INTEGER DEFAULT 587,
      smtp_username TEXT NOT NULL,
      smtp_password TEXT NOT NULL,
      is_active INTEGER DEFAULT 1,
      last_sync ${db._isProduction ? 'TIMESTAMP' : 'TEXT'},
      created_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"}${db._isProduction ? '' : ',\n  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE'}
    )`);

    // Emails (synced from IMAP)
    await db.run(`CREATE TABLE IF NOT EXISTS emails (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      account_id INTEGER NOT NULL,
      message_id TEXT NOT NULL,
      uid INTEGER NOT NULL,
      folder TEXT DEFAULT 'INBOX',
      folder_id INTEGER,
      from_address TEXT NOT NULL,
      from_name TEXT,
      to_address TEXT NOT NULL,
      to_name TEXT,
      cc TEXT,
      bcc TEXT,
      subject TEXT,
      body_text TEXT,
      body_html TEXT,
      received_date ${db._isProduction ? 'TIMESTAMP' : 'TEXT'},
      is_read INTEGER DEFAULT 0,
      is_starred INTEGER DEFAULT 0,
      has_attachments INTEGER DEFAULT 0,
      created_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"},
      UNIQUE(account_id, uid, folder)${db._isProduction ? '' : ',\n  FOREIGN KEY(account_id) REFERENCES email_accounts(id) ON DELETE CASCADE,\n  FOREIGN KEY(folder_id) REFERENCES email_folders(id) ON DELETE SET NULL'}
    )`);
    // Email custom folders (for organizing emails)
    await db.run(`CREATE TABLE IF NOT EXISTS email_folders (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      parent_folder INTEGER,
      sort_order INTEGER DEFAULT 0,
      created_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"}${db._isProduction ? '' : ',\n  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,\n  FOREIGN KEY(parent_folder) REFERENCES email_folders(id) ON DELETE CASCADE'}
    )`);
    
    // v112: Microsoft Graph (Office 365/Outlook) kolonner pa email_accounts
    for (const [col, def] of [
      ['auth_type', "TEXT DEFAULT 'imap'"],
      ['oauth_access_token', 'TEXT'],
      ['oauth_refresh_token', 'TEXT'],
      ['oauth_expires_at', 'TEXT'],
    ]) {
      try {
        await db.run(`ALTER TABLE email_accounts ADD COLUMN ${col} ${def}`);
        console.log(`✅ Added ${col} column to email_accounts table`);
      } catch (error) {
        if (error.message.includes('duplicate column') || error.message.includes('already exists')) {
          console.log(`ℹ️  ${col} column already exists in email_accounts table`);
        }
        // Ignore other errors - column might already exist
      }
    }
    
    try {
      // Try to add folder_id to emails table
      await db.run(`ALTER TABLE emails ADD COLUMN folder_id INTEGER`);
      console.log('✅ Added folder_id column to emails table');
    } catch (error) {
      if (error.message.includes('duplicate column') || error.message.includes('already exists')) {
        console.log('ℹ️  folder_id column already exists in emails table');
      }
      // Ignore other errors - column might already exist
    }
    
    try {
      // Try to add sort_order to email_folders table
      await db.run(`ALTER TABLE email_folders ADD COLUMN sort_order INTEGER DEFAULT 0`);
      console.log('✅ Added sort_order column to email_folders table');
    } catch (error) {
      if (error.message.includes('duplicate column') || error.message.includes('already exists')) {
        console.log('ℹ️  sort_order column already exists in email_folders table');
      }
      // Ignore other errors - column might already exist
    }
    
    try {
      // Try to add work_description to quotes table (for rich text editor)
      await db.run(`ALTER TABLE quotes ADD COLUMN work_description TEXT`);
      console.log('✅ Added work_description column to quotes table');
    } catch (error) {
      if (error.message.includes('duplicate column') || error.message.includes('already exists')) {
        console.log('ℹ️  work_description column already exists in quotes table');
      }
      // Ignore other errors - column might already exist
    }
    
    try {
      // Try to add order_address to quotes table (for order details edit)
      await db.run(`ALTER TABLE quotes ADD COLUMN order_address TEXT`);
      console.log('✅ Added order_address column to quotes table');
    } catch (error) {
      if (error.message.includes('duplicate column') || error.message.includes('already exists')) {
        console.log('ℹ️  order_address column already exists in quotes table');
      }
    }
    
    try {
      // Try to add order_postal_code to quotes table (for order details edit)
      await db.run(`ALTER TABLE quotes ADD COLUMN order_postal_code TEXT`);
      console.log('✅ Added order_postal_code column to quotes table');
    } catch (error) {
      if (error.message.includes('duplicate column') || error.message.includes('already exists')) {
        console.log('ℹ️  order_postal_code column already exists in quotes table');
      }
    }
    
    try {
      // Try to add order_city to quotes table (for order details edit)
      await db.run(`ALTER TABLE quotes ADD COLUMN order_city TEXT`);
      console.log('✅ Added order_city column to quotes table');
    } catch (error) {
      if (error.message.includes('duplicate column') || error.message.includes('already exists')) {
        console.log('ℹ️  order_city column already exists in quotes table');
      }
    }

    // v113: Kalender-tabel (planlaegte opgaver uden tidspunkter - hel-dags bjaelker)
    try {
      await db.run(`
        CREATE TABLE IF NOT EXISTS calendar_events (
          id SERIAL PRIMARY KEY,
          order_number VARCHAR(50),
          title TEXT NOT NULL,
          start_date DATE NOT NULL,
          end_date DATE NOT NULL,
          color VARCHAR(20) NOT NULL DEFAULT '#34a853',
          employee_names TEXT,
          created_by INTEGER,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_by INTEGER,
          updated_at TIMESTAMPTZ DEFAULT NOW()
        )
      `);
      console.log('✅ calendar_events table ready');
    } catch (error) {
      if (!error.message.includes('already exists')) {
        console.log('ℹ️ calendar_events:', error.message);
      }
    }

    // Arbejdsstatus for ordrer (fase 2: Igangværende) — 'approved' | 'in_progress'
    try {
      await db.run(`ALTER TABLE quotes ADD COLUMN order_stage TEXT DEFAULT NULL`);
      console.log('✅ Added order_stage column to quotes table');
    } catch (error) {
      if (error.message.includes('duplicate column') || error.message.includes('already exists')) {
        console.log('ℹ️  order_stage column already exists in quotes table');
      }
    }
    try {
      await db.run(`ALTER TABLE quotes ADD COLUMN started_at TIMESTAMP DEFAULT NULL`);
      console.log('✅ Added started_at column to quotes table');
    } catch (error) {
      if (error.message.includes('duplicate column') || error.message.includes('already exists')) {
        console.log('ℹ️  started_at column already exists in quotes table');
      }
    }
    try {
      await db.run(`ALTER TABLE quotes ADD COLUMN started_by INTEGER DEFAULT NULL`);
      console.log('✅ Added started_by column to quotes table');
    } catch (error) {
      if (error.message.includes('duplicate column') || error.message.includes('already exists')) {
        console.log('ℹ️  started_by column already exists in quotes table');
      }
    }
    
    // Migrate old customer contact data to customer_contacts table
    try {
      console.log('🔄 Migrating old customer contact data to customer_contacts...');
      
      // Get all customers
      const customers = await db.all('SELECT id, contact_person, email, phone FROM customers WHERE contact_person IS NOT NULL AND contact_person != \'\'');
      
      let migratedCount = 0;
      for (const customer of customers) {
        // Check if this customer already has a contact with the same name
        const existingContact = await db.get('SELECT id FROM customer_contacts WHERE customer_id = ? AND name = ?', [customer.id, customer.contact_person]);
        
        if (!existingContact) {
          // Create contact person from customer data
          await db.run(`
            INSERT INTO customer_contacts (customer_id, name, email, phone, is_primary)
            VALUES (?, ?, ?, ?, 1)
          `, [customer.id, customer.contact_person, customer.email || null, customer.phone || null]);
          migratedCount++;
        }
      }
      
      console.log(`✅ Migrated ${migratedCount} customer contacts from customers table`);
    } catch (error) {
      console.error('Migration warning:', error.message);
      // Don't fail - migration is optional
    }
    
    // Migrate existing files to have owner_id
    try {
      console.log('🔄 Migrating existing files to set owner_id...');
      
      // Set owner_id = uploaded_by for all files where owner_id is NULL
      const result = await db.run('UPDATE files SET owner_id = uploaded_by WHERE owner_id IS NULL');
      console.log(`✅ Set owner_id for ${result.changes || 0} files`);
    } catch (error) {
      console.error('File migration warning:', error.message);
      // Don't fail - migration is optional
    }
    
    // Try to add owner_id column to files table if it doesn't exist
    try {
      await db.run(`ALTER TABLE files ADD COLUMN owner_id INTEGER`);
      console.log('✅ Added owner_id column to files table');
      
      // Set owner_id = uploaded_by for all existing files
      await db.run('UPDATE files SET owner_id = uploaded_by WHERE owner_id IS NULL');
    } catch (error) {
      if (error.message.includes('duplicate column') || error.message.includes('already exists')) {
        console.log('ℹ️  owner_id column already exists in files table');
      }
      // Ignore other errors - column might already exist
    }

    // Email attachments
    await db.run(`CREATE TABLE IF NOT EXISTS email_attachments (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      email_id INTEGER NOT NULL,
      filename TEXT NOT NULL,
      original_name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      mime_type TEXT,
      created_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"}${db._isProduction ? '' : ',\n  FOREIGN KEY(email_id) REFERENCES emails(id) ON DELETE CASCADE'}
    )`);

    // Email labels (custom tags)
    await db.run(`CREATE TABLE IF NOT EXISTS email_labels (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      email_id INTEGER NOT NULL,
      label TEXT NOT NULL,
      created_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"}${db._isProduction ? '' : ',\n  FOREIGN KEY(email_id) REFERENCES emails(id) ON DELETE CASCADE'}
    )`);

    // Email to order links (for "Send to ordre" feature)
    await db.run(`CREATE TABLE IF NOT EXISTS email_ordre_links (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      email_id INTEGER NOT NULL,
      order_id INTEGER NOT NULL,
      pdf_document_id INTEGER,
      linked_by INTEGER NOT NULL,
      created_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"}${db._isProduction ? '' : ',\n  FOREIGN KEY(email_id) REFERENCES emails(id) ON DELETE CASCADE,\n  FOREIGN KEY(order_id) REFERENCES quotes(id) ON DELETE CASCADE,\n  FOREIGN KEY(pdf_document_id) REFERENCES order_documents(id) ON DELETE SET NULL,\n  FOREIGN KEY(linked_by) REFERENCES users(id)'}
    )`);

    // Materials (for time entries and order materials)
    await db.run(`CREATE TABLE IF NOT EXISTS materials (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      material_number TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      description TEXT,
      category TEXT,
      unit TEXT DEFAULT 'stk',
      cost_price ${db._isProduction ? 'DECIMAL(10,2)' : 'REAL'} NOT NULL,
      sales_price ${db._isProduction ? 'DECIMAL(10,2)' : 'REAL'} NOT NULL,
      is_active INTEGER DEFAULT 1,
      created_by INTEGER NOT NULL,
      created_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"},
      updated_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"}${db._isProduction ? '' : ',\n  FOREIGN KEY(created_by) REFERENCES users(id)'}
    )`);

    // Time entries (employee time tracking)
    await db.run(`CREATE TABLE IF NOT EXISTS time_entries (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      user_id INTEGER NOT NULL,
      order_id INTEGER,
      material_id INTEGER NOT NULL,
      date ${db._isProduction ? 'DATE' : 'TEXT'} NOT NULL,
      start_time ${db._isProduction ? 'TIME' : 'TEXT'} NOT NULL,
      end_time ${db._isProduction ? 'TIME' : 'TEXT'} NOT NULL,
      duration_hours ${db._isProduction ? 'DECIMAL(5,2)' : 'REAL'} NOT NULL,
      is_locked INTEGER DEFAULT 0,
      entry_type TEXT DEFAULT 'order',
      notes TEXT,
      created_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"},
      updated_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"}${db._isProduction ? '' : ',\n  FOREIGN KEY(user_id) REFERENCES users(id),\n  FOREIGN KEY(order_id) REFERENCES quotes(id),\n  FOREIGN KEY(material_id) REFERENCES materials(id)'}
    )`);

    // Order materials (both time entries and manual materials)
    await db.run(`CREATE TABLE IF NOT EXISTS order_materials (
      id ${db._isProduction ? 'SERIAL' : 'INTEGER'} PRIMARY KEY ${db._isProduction ? '' : 'AUTOINCREMENT'},
      order_id INTEGER NOT NULL,
      material_id INTEGER NOT NULL,
      quantity ${db._isProduction ? 'DECIMAL(10,2)' : 'REAL'} NOT NULL,
      unit_cost ${db._isProduction ? 'DECIMAL(10,2)' : 'REAL'} NOT NULL,
      unit_sale ${db._isProduction ? 'DECIMAL(10,2)' : 'REAL'} NOT NULL,
      total_cost ${db._isProduction ? 'DECIMAL(10,2)' : 'REAL'} NOT NULL,
      total_sale ${db._isProduction ? 'DECIMAL(10,2)' : 'REAL'} NOT NULL,
      added_by INTEGER NOT NULL,
      added_at ${db._isProduction ? 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP' : "TEXT DEFAULT (datetime('now'))"},
      source TEXT DEFAULT 'manual',
      time_entry_id INTEGER,
      notes TEXT${db._isProduction ? '' : ',\n  FOREIGN KEY(order_id) REFERENCES quotes(id) ON DELETE CASCADE,\n  FOREIGN KEY(material_id) REFERENCES materials(id),\n  FOREIGN KEY(added_by) REFERENCES users(id),\n  FOREIGN KEY(time_entry_id) REFERENCES time_entries(id) ON DELETE CASCADE'}
    )`);

    // v105: rabat-procent paa ordrematerialelinjer (Minuba-stil: 125 kr. - 20% = 100 kr./stk)
    try {
      await db.run(`ALTER TABLE order_materials ADD COLUMN discount_percent REAL DEFAULT 0`);
      console.log('✅ Added discount_percent column to order_materials table');
    } catch (error) {
      if (error.message.includes('duplicate column') || error.message.includes('already exists')) {
        console.log('ℹ️  order_materials.discount_percent column already exists');
      } else {
        throw error;
      }
    }

    // v106.2: sort_order til manuel roekkefoelge af linjer (Minuba-stil \u25b2\u25bc)
    try {
      await db.run(`ALTER TABLE order_materials ADD COLUMN sort_order INTEGER DEFAULT 0`);
      // Engangs-backfill: existinger linjer faar deres id som start-roekkefoelge
      await db.run(`UPDATE order_materials SET sort_order = id WHERE sort_order = 0 OR sort_order IS NULL`);
      console.log('✅ Added sort_order column to order_materials table');
    } catch (error) {
      if (error.message.includes('duplicate column') || error.message.includes('already exists')) {
        console.log('ℹ️  order_materials.sort_order column already exists');
      } else {
        throw error;
      }
    }

    // Add order_type column to quotes table (for calculation vs consumption)
    try {
      await db.run(`ALTER TABLE quotes ADD COLUMN order_type TEXT DEFAULT 'calculation'`);
      console.log('✅ Added order_type column to quotes table');
    } catch (error) {
      if (error.message.includes('duplicate column') || error.message.includes('already exists')) {
        console.log('ℹ️  order_type column already exists in quotes table');
      }
    }

    // Fælles filer: sikr at der altid findes præcis én top-level firmamappe
    try {
      const existingCompany = await db.get('SELECT id FROM folders WHERE is_company_folder = 1 AND parent_id IS NULL LIMIT 1');
      if (existingCompany) {
        console.log('INFO: Firmamappe findes allerede - ingen oprettelse');
      } else {
        let creator = await db.get('SELECT id FROM users WHERE is_admin = 1 ORDER BY id LIMIT 1');
        if (!creator) creator = await db.get('SELECT id FROM users ORDER BY id LIMIT 1');
        await db.run('INSERT INTO folders (name, parent_id, created_by, is_company_folder) VALUES (?, NULL, ?, 1)', ['SG Seest Gulvteknik', creator ? creator.id : null]);
        console.log('Firma mappe oprettet: SG Seest Gulvteknik (vises som "Fælles filer")');
      }
    } catch (companyErr) {
      console.error('Kunne ikke sikre firmamappe:', companyErr.message);
    }

    // --- v101: Unik ordrenummer-garanti (dubletter kan aldrig ske igen) ---
    try {
      await db.run('CREATE UNIQUE INDEX IF NOT EXISTS idx_quotes_order_number_unique ON quotes(order_number)');
      console.log('✅ Unik index på quotes.order_number klar');
    } catch (e) {
      console.warn('⚠️ Kunne ikke oprette unik index på order_number (dubletter i gamle data?):', e.message);
    }

    // --- v101: Ren slaede - slet ALLE sags-relaterede data ved opstart ---
    // Aktiveres KUN med miljoevariabel RESET_ORDERS=1 (saettes i Render Environment,
    // og FJERNES igen efter foerste opstart - ellers slettes nye ordrer ved hver deploy!)
    if (String(process.env.RESET_ORDERS || '').trim() === '1') {
      console.log('🧹 RESET_ORDERS=1 - sletter alle tilbud/ordrer og tilhoerende data...');
      // v101.1: Slaa fremmednoegle-tjek fra under sletningen, ellers afvises
      // quotes-sletningen af tabeller der stadig peger paa ordrerne
      try {
        if (db._raw && typeof db._raw.pragma === 'function') db._raw.pragma('foreign_keys = OFF');
        else await db.run('PRAGMA foreign_keys = OFF');
      } catch (e) { /* Postgres: noegler haandteres af slette-raekkefoelgen */ }
      const tables = [
        'order_timeline',      // ordre-historik
        'order_documents',     // v106.4: dokumenter/billeder i dokumentation
        'order_notes',         // v106.4: ordrer-noter
        'order_materials',     // tids-/materialeforbrug
        'order_expenses',      // udgifter
        'invoice_lines',       // fakturalinjer
        'invoices',            // fakturaer
        'quote_attachments',   // tilbud-filer
        'quote_lines',         // tilbudslinjer
        'quotes'               // tilbud/ordrer selv
      ];
      for (const t of tables) {
        try {
          const r = await db.run(`DELETE FROM ${t}`);
          console.log(`   🗑️  ${t}: ${r.changes ?? 'ok'} rækker slettet`);
        } catch (e) {
          console.warn(`   ⚠️ ${t}: ${e.message}`);
        }
      }
      try {
        if (db._raw && typeof db._raw.pragma === 'function') db._raw.pragma('foreign_keys = ON');
        else await db.run('PRAGMA foreign_keys = ON');
      } catch (e) { /* ignore */ }
      // SQLite: nulstil autoincrement, saa foerste ordre igen bliver 0001
      try { await db.run("DELETE FROM sqlite_sequence WHERE name IN ('quotes','quote_lines','quote_attachments','invoices','invoice_lines','order_expenses','order_materials','order_timeline','order_documents','order_notes')"); } catch (e) { /* Postgres eller tabel findes ikke */ }
      console.log('✅ Ren slaede gennemfoert - næste ordre får nummer 0001');
    }

    // --- v188: Mobil-PWA migration ---
    // Sikkerhedskopi foer migration: VACUUM INTO /data/backup-foer-mobil.db
    // (kun hvis filen ikke findes i forvejen). Fejler backuppen, maas migrationen
    // IKKE koere - vi smider en fejl saa serveren ikke starter med umigreret DB.
    try {
      const fsMod = await import('fs');
      const pathMod = await import('path');
      const { fileURLToPath } = await import('url');
      const __dir = pathMod.dirname(fileURLToPath(import.meta.url));
      const dataDir = process.env.DATA_DIR || __dir;
      const backupPath = pathMod.join(dataDir, 'backup-foer-mobil.db');
      if (!fsMod.existsSync(backupPath)) {
        console.log('💾 Sikkerhedskopi foer mobil-migration: ' + backupPath);
        await db.run(`VACUUM INTO '${backupPath.replace(/'/g, "''")}'`);
        console.log('✅ Backup gennemfoert');
      } else {
        console.log('ℹ️ Backup findes allerede, springes over: ' + backupPath);
      }
    } catch (backupError) {
      console.error('❌ Backup foer migration FEJLEDE - migration ufoert:', backupError.message);
      throw new Error('Migration afbrudt: backup fejlede (' + backupError.message + ')');
    }

    // users.token_version: "Log ud fra alle enheder". Gamle tokens uden "ver"
    // behandles som ver=0, saa ingen eksisterende brugere logges ud ved opdateringen.
    {
      const cols = await db.all(`PRAGMA table_info(users)`);
      if (!cols.some(c => c.name === 'token_version')) {
        await db.run(`ALTER TABLE users ADD COLUMN token_version INTEGER DEFAULT 0`);
        console.log('✅ Added token_version column to users table');
      }
      // Idempotens til offline-koen (mobil): unikt klient-id pr. registrering/billede
      const tcols = await db.all(`PRAGMA table_info(time_entries)`);
      if (!tcols.some(c => c.name === 'client_id')) {
        await db.run(`ALTER TABLE time_entries ADD COLUMN client_id TEXT`);
        console.log('✅ Added client_id column to time_entries table');
      }
      const dcols = await db.all(`PRAGMA table_info(order_documents)`);
      if (!dcols.some(c => c.name === 'client_id')) {
        await db.run(`ALTER TABLE order_documents ADD COLUMN client_id TEXT`);
        console.log('✅ Added client_id column to order_documents table');
      }
      await db.run(`CREATE UNIQUE INDEX IF NOT EXISTS idx_time_entries_client ON time_entries(client_id) WHERE client_id IS NOT NULL`);
      await db.run(`CREATE UNIQUE INDEX IF NOT EXISTS idx_order_documents_client ON order_documents(client_id) WHERE client_id IS NOT NULL`);
      console.log('✅ Mobil-migration gennemfoert');
    }

    console.log('✅ All database tables initialized successfully!');
  } catch (error) {
    console.error('❌ Database initialization failed:', error);
    throw error;
  }
}
