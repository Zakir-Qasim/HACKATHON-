/**
 * MaintainIQ AI Triage Service
 * Handles issue analysis using live Google Gemini API integration or an intelligent local fallback NLP engine.
 */

const AITriageService = {
    /**
     * Analyzes a user complaint and returns diagnostic insights.
     * @param {string} complaint - The raw text description from the user.
     * @param {Object} asset - The asset object under review.
     * @param {string} apiKey - Optional Gemini API Key.
     * @returns {Promise<Object>} The structured triage recommendation.
     */
    async analyzeIssue(complaint, asset, apiKey = '') {
        if (apiKey && apiKey.trim().startsWith('AIzaSy')) {
            try {
                return await this._callGeminiAPI(complaint, asset, apiKey);
            } catch (error) {
                console.error("Gemini API call failed, falling back to local NLP engine:", error);
                return this._localMockTriage(complaint, asset);
            }
        } else {
            // Simulated network latency for smooth UI transitions
            await new Promise(resolve => setTimeout(resolve, 800));
            return this._localMockTriage(complaint, asset);
        }
    },

    /**
     * Rules-based local NLP fallback processor
     */
    _localMockTriage(complaint, asset) {
        const text = complaint.toLowerCase();
        let category = asset.category || "General";
        let priority = "Medium";
        let title = `Issue with ${asset.name}`;
        let possibleCauses = ["General wear and tear", "Hardware configuration misalignment"];
        let initialChecks = ["Verify basic power connections", "Inspect for physical structural damage"];
        let recurringPatternWarning = null;

        // Dynamic keyword indexing mapping matching select selectors
        if (text.includes('flicker') || text.includes('display') || text.includes('hdmi') || text.includes('screen') || text.includes('projector')) {
            category = "AV / Electronics";
            title = "Display Connectivity & Signal Distortion";
            possibleCauses = ["Damaged HDMI interfaces or interface cable core termination failure", "Faulty input signal frequency processing hardware"];
            initialChecks = ["Swap display cable source with a verified high-durability braided replacement", "Cycle master power supply unit and re-verify interface input channel selection"];
        } else if (text.includes('leak') || text.includes('ac') || text.includes('cold') || text.includes('hot') || text.includes('cooling') || text.includes('hvac')) {
            category = "HVAC / Cooling";
            title = "HVAC Thermal Modulation Failure";
            priority = "High";
            possibleCauses = ["Refrigerant level depletion or compressor mechanical block", "Blocked air filtration medium causing airflow restrictions"];
            initialChecks = ["Clear peripheral obstructions around intake ventilation grills", "Check electronic thermostat control parameters for systemic read error logs"];
        } else if (text.includes('spark') || text.includes('power') || text.includes('wire') || text.includes('short') || text.includes('shock')) {
            category = "Electrical";
            title = "Critical Short Circuit / Electrical Fault";
            priority = "Critical";
            possibleCauses = ["Insulation breakdown across distribution line conductors", "Terminal overload inducing safety breaker activation"];
            initialChecks = ["Isolate primary power breaker switches immediately", "Inspect exposed junction nodes safely for visual thermal discoloration signs"];
        }

        // Contextual emergency keyword level modifications
        if (text.includes('smoke') || text.includes('fire') || text.includes('danger') || text.includes('shock')) {
            priority = "Critical";
        } else if (text.includes('broken') || text.includes('urgent') || text.includes('not working')) {
            priority = "High";
        }

        // Triage safety tracking evaluation check against asset historical frequency
        if (asset.historyCount && asset.historyCount >= 2) {
            recurringPatternWarning = `High frequency failure rate observed: This asset has logged ${asset.historyCount} past failure points. System suggests comprehensive lifecycle engineering assessment.`;
        }

        return {
            title,
            category,
            priority,
            possibleCauses,
            initialChecks,
            recurringPatternWarning
        };
    },

    /**
     * Dynamic call to the Google Gemini live endpoint
     */
    async _callGeminiAPI(complaint, asset, apiKey) {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
        
        const promptSystemRules = `
            You are an expert industrial asset maintenance assistant tracking technical triage parameters.
            Analyze this technician/user maintenance complaint description: "${complaint}".
            The target item is: Name: "${asset.name}", Location: "${asset.location}", Current Category: "${asset.category}", Historic Failure Log Count: ${asset.historyCount || 0}.

            Respond ONLY with a valid, clean JSON block matching this structural scheme exactly with no markdown blocks or surrounding text wrappers:
            {
                "title": "A precise professional system short technical title summarizes the root failure mode.",
                "category": "Must switch strictly to one of: 'AV / Electronics', 'HVAC / Cooling', 'Electrical', 'Furniture / Hardware', 'IT / Infrastructure', 'General'",
                "priority": "Must strictly align with one of: 'Low', 'Medium', 'High', 'Critical'",
                "possibleCauses": ["Cause 1 string summary path", "Cause 2 string summary path"],
                "initialChecks": ["Safety verify step 1", "Verify step 2"],
                "recurringPatternWarning": "If historic failure logs count is 2 or more, generate a detailed message indicating a systemic issue, otherwise null."
            }
        `;

        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                contents: [{ parts: [{ text: promptSystemRules }] }]
            })
        });

        if (!response.ok) {
            throw new Error(`HTTP network error returned: status code ${response.status}`);
        }

        const data = await response.json();
        let rawText = data.candidates[0].content.parts[0].text.trim();
        
        // Clean away markdown backticks if returned by the LLM
        if (rawText.startsWith('```json')) rawText = rawText.substring(7);
        if (rawText.startsWith('```')) rawText = rawText.substring(3);
        if (rawText.endsWith('```')) rawText = rawText.substring(0, rawText.length - 3);
        
        return JSON.parse(rawText.trim());
    }
};