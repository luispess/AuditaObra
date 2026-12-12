package br.com.auditaobra.app.ui.viewmodel

import androidx.lifecycle.ViewModel
import br.com.auditaobra.app.data.model.*
import br.com.auditaobra.app.data.repository.AuditaObraRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

enum class AppTab(val id: String, val label: String) {
    DASHBOARD("dashboard", "Início"),
    RECIBO("recibo", "Recibos"),
    AUDITAR("auditar", "Auditar"),
    ASSISTENTE("assistente", "Copiloto IA"),
    CONQUISTAS("conquistas", "Conquistas"),
    PERFIL("perfil", "Perfil")
}

class AuditaObraViewModel(
    private val repository: AuditaObraRepository = AuditaObraRepository()
) : ViewModel() {

    private val _currentTab = MutableStateFlow(AppTab.DASHBOARD)
    val currentTab: StateFlow<AppTab> = _currentTab.asStateFlow()

    private val _toastMessage = MutableStateFlow<String?>(null)
    val toastMessage: StateFlow<String?> = _toastMessage.asStateFlow()

    private val _showNewProjectModal = MutableStateFlow(false)
    val showNewProjectModal: StateFlow<Boolean> = _showNewProjectModal.asStateFlow()

    private val _showUploadModal = MutableStateFlow(false)
    val showUploadModal: StateFlow<Boolean> = _showUploadModal.asStateFlow()

    private val _activeLegalDoc = MutableStateFlow<LegalDocType?>(null)
    val activeLegalDoc: StateFlow<LegalDocType?> = _activeLegalDoc.asStateFlow()

    val currentUser: StateFlow<AuthUser?> = repository.currentUser
    val projects: StateFlow<List<ProjectItem>> = repository.projects
    val activeProjectId: StateFlow<String> = repository.activeProjectId
    val receipts: StateFlow<List<ReceiptRecord>> = repository.receipts
    val selectedReceiptId: StateFlow<String> = repository.selectedReceiptId
    val alerts: StateFlow<List<AuditAlertRow>> = repository.alerts
    val auditFilter: StateFlow<String> = repository.auditFilter
    val auditRules: StateFlow<AuditRules> = repository.auditRules
    val assistantMessages: StateFlow<List<AssistantMessage>> = repository.assistantMessages
    val challenges: StateFlow<List<ChallengeItem>> = repository.challenges
    val badges: StateFlow<List<BadgeItem>> = repository.badges
    val rewards: StateFlow<List<RewardItem>> = repository.rewards
    val ranking: StateFlow<List<RankingItem>> = repository.ranking

    fun selectTab(tab: AppTab) {
        _currentTab.value = tab
    }

    fun openLegalDoc(docType: LegalDocType) {
        _activeLegalDoc.value = docType
    }

    fun closeLegalDoc() {
        _activeLegalDoc.value = null
    }

    fun showToast(msg: String) {
        _toastMessage.value = msg
    }

    fun clearToast() {
        _toastMessage.value = null
    }

    fun setShowNewProjectModal(show: Boolean) {
        _showNewProjectModal.value = show
    }

    fun setShowUploadModal(show: Boolean) {
        _showUploadModal.value = show
    }

    fun loginDemo() {
        repository.loginDemo()
        _currentTab.value = AppTab.DASHBOARD
        showToast("Bem-vindo(a) à demonstração do AuditaObra!")
    }

    fun login(name: String, email: String, phone: String, nicheId: String) {
        repository.loginWithCredentials(name, email, phone, nicheId)
        _currentTab.value = AppTab.DASHBOARD
        showToast("Sessão iniciada com sucesso.")
    }

    fun logout() {
        repository.logout()
        showToast("Sessão encerrada.")
    }

    fun selectProject(projectId: String) {
        repository.selectProject(projectId)
    }

    fun selectReceipt(receiptId: String) {
        repository.selectReceipt(receiptId)
        _currentTab.value = AppTab.RECIBO
    }

    fun setAuditFilter(filter: String) {
        repository.setAuditFilter(filter)
    }

    fun updateRules(rules: AuditRules) {
        repository.updateRules(rules)
        showToast("Regras de auditoria atualizadas.")
    }

    fun createProject(name: String, client: String, category: String, budget: Double) {
        if (name.isBlank()) {
            showToast("Informe o nome do projeto.")
            return
        }
        repository.addProject(name, client.ifBlank { "Cliente Direto" }, category, budget)
        _showNewProjectModal.value = false
        showToast("Obra/Projeto cadastrado!")
    }

    fun approveReceipt(receiptId: String) {
        repository.approveReceipt(receiptId)
        showToast("Recibo aprovado com laudo forense!")
    }

    fun reportReceipt(receiptId: String, reason: String) {
        repository.reportReceipt(receiptId, reason)
        showToast("Alerta reportado ao fornecedor.")
    }

    fun rejectReceipt(receiptId: String) {
        repository.rejectReceipt(receiptId)
        showToast("Pagamento glosado e bloqueado.")
    }

    fun addComment(receiptId: String, text: String) {
        repository.addCommentToReceipt(receiptId, text)
        showToast("Observação técnica adicionada.")
    }

    fun resolveAlert(alertId: String) {
        repository.resolveAlert(alertId)
        showToast("Alerta marcado como resolvido.")
    }

    fun dismissAlert(alertId: String) {
        repository.dismissAlert(alertId)
        showToast("Alerta descartado.")
    }

    fun updateProfile(
        name: String,
        role: String,
        phone: String,
        pixKey: String,
        pixType: String,
        professionalDoc: String,
        reportSignature: String,
        nicheId: String
    ) {
        repository.updateProfile(name, role, phone, pixKey, pixType, professionalDoc, reportSignature, nicheId)
        showToast("Perfil profissional salvo!")
    }

    fun analyzeNewReceipt(
        supplier: String,
        cnpj: String,
        amount: Double,
        isScheduled: Boolean,
        category: String,
        notes: String
    ) {
        if (amount <= 0.0) {
            showToast("Informe um valor válido.")
            return
        }
        val record = repository.simulateAnalyzeReceipt(supplier, cnpj, amount, isScheduled, category, notes)
        _showUploadModal.value = false
        _currentTab.value = AppTab.RECIBO
        showToast("Comprovante periciado! Score: ${record.forensicReport?.authenticityScore}/100")
    }

    fun sendAssistantQuery(prompt: String, channel: String = "WhatsApp") {
        if (prompt.isBlank()) return
        repository.sendAssistantMessage(prompt, channel)
    }
}
