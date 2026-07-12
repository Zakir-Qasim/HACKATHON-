/**
 * Firebase Configuration & Unified Database Adapter
 * Seamlessly manages Firebase connection and falls back to LocalStorage mock.
 */

// Hardcoded Firebase configuration for project: asset-4c334
const FIREBASE_CONFIG = {
    apiKey: "AIzaSyBHQGonTLUJbjLwuq5wHBgcso0LNRbkteQ",
    authDomain: "asset-4c334.firebaseapp.com",
    projectId: "asset-4c334",
    storageBucket: "asset-4c334.firebasestorage.app",
    messagingSenderId: "461464002856",
    appId: "1:461464002856:web:799d4473f97664e0a3301d",
    measurementId: "G-8F9EEJPMTN"
};

const DBAdapter = {
    firebaseApp: null,
    db: null,
    auth: null,
    isFirebase: false,

    // Initial check and activation
    init() {
        let config;
        const configStr = localStorage.getItem('maintainiq_firebase_config');
        if (configStr) {
            try {
                config = JSON.parse(configStr);
            } catch (e) {
                console.warn("Invalid localStorage config, using hardcoded config.");
                config = FIREBASE_CONFIG;
            }
        } else {
            config = FIREBASE_CONFIG;
        }

        // Persist to localStorage so Settings panel stays in sync
        localStorage.setItem('maintainiq_firebase_config', JSON.stringify(config));

        if (config && config.apiKey && config.projectId) {
            // Check if firebase script is loaded
            if (window.firebase) {
                try {
                    if (!firebase.apps.length) {
                        this.firebaseApp = firebase.initializeApp(config);
                    } else {
                        this.firebaseApp = firebase.app();
                    }
                    this.db = firebase.firestore();
                    this.auth = firebase.auth();
                    this.isFirebase = true;

                    // Initialize Analytics if available
                    if (firebase.analytics) {
                        firebase.analytics();
                    }

                    console.log("✅ Firebase initialized successfully — connected to project:", config.projectId);
                    return true;
                } catch (err) {
                    console.error("Firebase initialization error:", err);
                }
            } else {
                console.warn("Firebase SDK script not loaded on page. Falling back to Mock DB.");
            }
        }

        this.isFirebase = false;
        console.log("Running in Local Mock Database Mode.");
        this.seedMockDataIfEmpty();
        return false;
    },

    // Seed mock data for evaluation
    seedMockDataIfEmpty() {
        if (!localStorage.getItem('maintainiq_assets')) {
            const initialAssets = [
                {
                    id: "asset_1",
                    code: "PROJ-01",
                    name: "Classroom Projector 01",
                    category: "AV / Electronics",
                    location: "Room 101",
                    condition: "Good",
                    status: "Operational",
                    lastServiceDate: "2026-06-15",
                    nextServiceDate: "2026-12-15",
                    createdAt: new Date().toISOString()
                },
                {
                    id: "asset_2",
                    code: "AC-UNIT-04",
                    name: "Split AC Unit",
                    category: "HVAC / Cooling",
                    location: "Lab B",
                    condition: "Fair",
                    status: "Issue Reported",
                    lastServiceDate: "2026-05-10",
                    nextServiceDate: "2026-11-10",
                    createdAt: new Date().toISOString()
                },
                {
                    id: "asset_3",
                    code: "GEN-50KVA",
                    name: "Backup Diesel Generator",
                    category: "Electrical",
                    location: "Power Yard",
                    condition: "Excellent",
                    status: "Operational",
                    lastServiceDate: "2026-07-01",
                    nextServiceDate: "2026-08-01",
                    createdAt: new Date().toISOString()
                },
                {
                    id: "asset_4",
                    code: "CHAIR-ERG-09",
                    name: "Ergonomic Office Chair",
                    category: "Furniture / Hardware",
                    location: "Staff Room",
                    condition: "Poor",
                    status: "Under Inspection",
                    lastServiceDate: "2025-12-01",
                    nextServiceDate: "2026-06-01",
                    createdAt: new Date().toISOString()
                },
                {
                    id: "asset_5",
                    code: "ROUTER-CIS-02",
                    name: "Cisco Core Router",
                    category: "IT / Infrastructure",
                    location: "Server Room",
                    condition: "Excellent",
                    status: "Operational",
                    lastServiceDate: "2026-01-20",
                    nextServiceDate: "2027-01-20",
                    createdAt: new Date().toISOString()
                }
            ];
            localStorage.setItem('maintainiq_assets', JSON.stringify(initialAssets));

            // Seed initial history
            const initialHistory = [
                {
                    id: "hist_1",
                    assetId: "asset_1",
                    action: "Asset Registered",
                    actor: "Admin System",
                    details: "Created record for Classroom Projector 01",
                    createdAt: new Date().toISOString()
                },
                {
                    id: "hist_2",
                    assetId: "asset_2",
                    action: "Asset Registered",
                    actor: "Admin System",
                    details: "Created record for Split AC Unit",
                    createdAt: new Date(Date.now() - 86400000 * 5).toISOString()
                },
                {
                    id: "hist_3",
                    assetId: "asset_2",
                    action: "Issue Submitted",
                    actor: "Public User (Ali)",
                    details: "Issue reported: The AC is leaking water and cooling is weak.",
                    createdAt: new Date(Date.now() - 3600000 * 2).toISOString()
                }
            ];
            localStorage.setItem('maintainiq_history', JSON.stringify(initialHistory));

            // Seed initial issue for AC Unit
            const initialIssues = [
                {
                    id: "issue_1",
                    assetId: "asset_2",
                    issueNumber: "REQ-1001",
                    title: "AC Water Leakage and Reduced Performance",
                    description: "The AC is leaking water, making unusual noise, and cooling is weak.",
                    priority: "High",
                    category: "HVAC / Cooling",
                    status: "Reported",
                    reporterName: "Ali",
                    reporterEmail: "ali@smit.edu",
                    assignedTechnicianId: "",
                    aiGenerated: true,
                    aiEdited: false,
                    createdAt: new Date(Date.now() - 3600000 * 2).toISOString()
                }
            ];
            localStorage.setItem('maintainiq_issues', JSON.stringify(initialIssues));
        }
    },

    // Reset database helper (useful for Hackathon testers)
    resetDatabase() {
        localStorage.removeItem('maintainiq_assets');
        localStorage.removeItem('maintainiq_issues');
        localStorage.removeItem('maintainiq_maintenance_records');
        localStorage.removeItem('maintainiq_history');
        this.seedMockDataIfEmpty();
    },

    // Assets API
    async getAssets() {
        if (this.isFirebase) {
            const snapshot = await this.db.collection('assets').orderBy('createdAt', 'desc').get();
            const list = [];
            snapshot.forEach(doc => list.push({ id: doc.id, ...doc.data() }));
            return list;
        } else {
            return JSON.parse(localStorage.getItem('maintainiq_assets') || '[]');
        }
    },

    async getAssetById(id) {
        if (this.isFirebase) {
            const doc = await this.db.collection('assets').doc(id).get();
            return doc.exists ? { id: doc.id, ...doc.data() } : null;
        } else {
            const list = await this.getAssets();
            return list.find(a => a.id === id) || null;
        }
    },

    async saveAsset(asset) {
        // Validate uniqueness of asset code
        const allAssets = await this.getAssets();
        const codeExists = allAssets.some(a => a.code.toLowerCase() === asset.code.toLowerCase() && a.id !== asset.id);
        if (codeExists) {
            throw new Error(`Duplicate Asset Code: ${asset.code} is already registered.`);
        }

        if (this.isFirebase) {
            if (asset.id) {
                const id = asset.id;
                delete asset.id;
                await this.db.collection('assets').doc(id).update(asset);
                return { id, ...asset };
            } else {
                const docRef = await this.db.collection('assets').add({
                    ...asset,
                    createdAt: new Date().toISOString()
                });
                return { id: docRef.id, ...asset };
            }
        } else {
            const list = await this.getAssets();
            if (asset.id) {
                const idx = list.findIndex(a => a.id === asset.id);
                if (idx !== -1) {
                    list[idx] = { ...list[idx], ...asset };
                }
            } else {
                asset.id = "asset_" + Math.random().toString(36).substr(2, 9);
                asset.createdAt = new Date().toISOString();
                list.unshift(asset);
            }
            localStorage.setItem('maintainiq_assets', JSON.stringify(list));
            return asset;
        }
    },

    // Issues API
    async getIssues() {
        if (this.isFirebase) {
            const snapshot = await this.db.collection('issues').orderBy('createdAt', 'desc').get();
            const list = [];
            snapshot.forEach(doc => list.push({ id: doc.id, ...doc.data() }));
            return list;
        } else {
            return JSON.parse(localStorage.getItem('maintainiq_issues') || '[]');
        }
    },

    async getIssueById(id) {
        if (this.isFirebase) {
            const doc = await this.db.collection('issues').doc(id).get();
            return doc.exists ? { id: doc.id, ...doc.data() } : null;
        } else {
            const list = await this.getIssues();
            return list.find(i => i.id === id) || null;
        }
    },

    async saveIssue(issue) {
        if (this.isFirebase) {
            const countSnapshot = await this.db.collection('issues').get();
            const num = 1000 + countSnapshot.size + 1;
            issue.issueNumber = `REQ-${num}`;
            if (!issue.createdAt) {
                issue.createdAt = new Date().toISOString();
            }

            const docRef = await this.db.collection('issues').add(issue);
            
            // Also update parent asset status
            await this.db.collection('assets').doc(issue.assetId).update({
                status: "Issue Reported"
            });

            return { id: docRef.id, ...issue };
        } else {
            const list = await this.getIssues();
            const num = 1000 + list.length + 1;
            issue.id = "issue_" + Math.random().toString(36).substr(2, 9);
            issue.issueNumber = `REQ-${num}`;
            if (!issue.createdAt) {
                issue.createdAt = new Date().toISOString();
            }
            list.unshift(issue);
            localStorage.setItem('maintainiq_issues', JSON.stringify(list));

            // Also update parent asset status
            const assetList = await this.getAssets();
            const aIdx = assetList.findIndex(a => a.id === issue.assetId);
            if (aIdx !== -1) {
                assetList[aIdx].status = "Issue Reported";
                localStorage.setItem('maintainiq_assets', JSON.stringify(assetList));
            }

            return issue;
        }
    },

    async updateIssue(issueId, updates) {
        if (this.isFirebase) {
            await this.db.collection('issues').doc(issueId).update(updates);
            return { id: issueId, ...updates };
        } else {
            const list = await this.getIssues();
            const idx = list.findIndex(i => i.id === issueId);
            if (idx !== -1) {
                list[idx] = { ...list[idx], ...updates };
                localStorage.setItem('maintainiq_issues', JSON.stringify(list));
                return list[idx];
            }
            return null;
        }
    },

    // Maintenance Records API
    async getMaintenanceRecords() {
        if (this.isFirebase) {
            const snapshot = await this.db.collection('maintenance_records').orderBy('completedAt', 'desc').get();
            const list = [];
            snapshot.forEach(doc => list.push({ id: doc.id, ...doc.data() }));
            return list;
        } else {
            return JSON.parse(localStorage.getItem('maintainiq_maintenance_records') || '[]');
        }
    },

    async saveMaintenanceRecord(record) {
        // Assert validations: Cost cannot be negative
        if (Number(record.cost) < 0) {
            throw new Error("Maintenance cost cannot be negative.");
        }

        // Fix logic bug: Honor selected calendar completion dates from forms if passed down
        if (!record.completedAt) {
            record.completedAt = new Date().toISOString();
        }

        if (this.isFirebase) {
            const docRef = await this.db.collection('maintenance_records').add(record);
            return { id: docRef.id, ...record };
        } else {
            const list = await this.getMaintenanceRecords();
            if (!record.id) {
                record.id = "record_" + Math.random().toString(36).substr(2, 9);
            }
            list.unshift(record);
            localStorage.setItem('maintainiq_maintenance_records', JSON.stringify(list));
            return record;
        }
    },

    // Asset History/Audit Trail API
    async getAssetHistory(assetId) {
        if (this.isFirebase) {
            const snapshot = await this.db.collection('asset_history')
                .where('assetId', '==', assetId)
                .get();
            const list = [];
            snapshot.forEach(doc => list.push({ id: doc.id, ...doc.data() }));
            return list.sort((a,b) => new Date(b.createdAt) - new Date(a.createdAt));
        } else {
            const allHistory = JSON.parse(localStorage.getItem('maintainiq_history') || '[]');
            return allHistory
                .filter(h => h.assetId === assetId)
                .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        }
    },

    async addHistory(assetId, action, actor, details) {
        const item = {
            assetId,
            action,
            actor,
            details,
            createdAt: new Date().toISOString()
        };

        if (this.isFirebase) {
            await this.db.collection('asset_history').add(item);
        } else {
            const allHistory = JSON.parse(localStorage.getItem('maintainiq_history') || '[]');
            item.id = "hist_" + Math.random().toString(36).substr(2, 9);
            allHistory.unshift(item);
            localStorage.setItem('maintainiq_history', JSON.stringify(allHistory));
        }
    }
};

window.DBAdapter = DBAdapter;