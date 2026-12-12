package br.com.auditaobra.app.data.model

data class AuthUser(
    val id: String,
    val name: String,
    val email: String,
    val role: String,
    val phone: String = "",
    val pixKey: String = "",
    val pixType: String = "CNPJ",
    val professionalDoc: String = "",
    val reportSignature: String = "",
    val avatarUrl: String = "",
    val orgName: String = "",
    val nicheId: String = "obras_imoveis",
    val documentNumber: String = "",
    val birthDate: String = "",
    val xpTotal: Int = 1850,
    val level: Int = 4,
    val levelXp: Int = 350,
    val nextLevelXp: Int = 500,
    val streakDays: Int = 12,
    val savedMonth: Double = 4280.0,
    val savedTotal: Double = 24650.0,
    val hoursSaved: Int = 34,
    val notesOrganized: Int = 58,
    val referralCode: String = "AUDITA-OBRA-2026"
)
