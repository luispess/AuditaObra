package br.com.auditaobra.app

import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import br.com.auditaobra.app.ui.components.*
import br.com.auditaobra.app.ui.screens.*
import br.com.auditaobra.app.ui.theme.AuditaObraTheme
import br.com.auditaobra.app.ui.viewmodel.AppTab
import br.com.auditaobra.app.ui.viewmodel.AuditaObraViewModel

class MainActivity : ComponentActivity() {

    private val viewModel: AuditaObraViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        setContent {
            AuditaObraTheme {
                val context = LocalContext.current
                val user by viewModel.currentUser.collectAsState()
                val currentTab by viewModel.currentTab.collectAsState()
                val projects by viewModel.projects.collectAsState()
                val activeProjectId by viewModel.activeProjectId.collectAsState()
                val receipts by viewModel.receipts.collectAsState()
                val selectedReceiptId by viewModel.selectedReceiptId.collectAsState()
                val alerts by viewModel.alerts.collectAsState()
                val auditFilter by viewModel.auditFilter.collectAsState()
                val auditRules by viewModel.auditRules.collectAsState()
                val assistantMessages by viewModel.assistantMessages.collectAsState()
                val challenges by viewModel.challenges.collectAsState()
                val badges by viewModel.badges.collectAsState()
                val rewards by viewModel.rewards.collectAsState()
                val ranking by viewModel.ranking.collectAsState()

                val showNewProjectModal by viewModel.showNewProjectModal.collectAsState()
                val showUploadModal by viewModel.showUploadModal.collectAsState()
                val activeLegalDoc by viewModel.activeLegalDoc.collectAsState()
                val toastMessage by viewModel.toastMessage.collectAsState()

                // Toast observer
                LaunchedEffect(toastMessage) {
                    toastMessage?.let { msg ->
                        Toast.makeText(context, msg, Toast.LENGTH_SHORT).show()
                        viewModel.clearToast()
                    }
                }

                // Handle back press for legal screen or non-dashboard tabs
                BackHandler(enabled = activeLegalDoc != null) {
                    viewModel.closeLegalDoc()
                }

                BackHandler(enabled = activeLegalDoc == null && currentTab != AppTab.DASHBOARD && user != null) {
                    viewModel.selectTab(AppTab.DASHBOARD)
                }

                val currentLegal = activeLegalDoc
                if (currentLegal != null) {
                    LegalDocumentScreen(
                        docType = currentLegal,
                        onSwitchDoc = { viewModel.openLegalDoc(it) },
                        onBack = { viewModel.closeLegalDoc() },
                        onToast = { viewModel.showToast(it) }
                    )
                } else if (user == null) {
                    SplashScreen(
                        onLoginDemo = { viewModel.loginDemo() },
                        onLoginCustom = { name, email, phone, nicheId ->
                            viewModel.login(name, email, phone, nicheId)
                        },
                        onOpenLegalDoc = { viewModel.openLegalDoc(it) }
                    )
                } else {
                    val openAlertsCount = alerts.count { it.status == "ABERTO" }

                    Scaffold(
                        topBar = {
                            TopHeader(
                                user = user,
                                onProfileClick = { viewModel.selectTab(AppTab.PERFIL) },
                                onNewProjectClick = { viewModel.setShowNewProjectModal(true) }
                            )
                        },
                        bottomBar = {
                            BottomNavBar(
                                currentTab = currentTab,
                                onTabSelected = { viewModel.selectTab(it) },
                                openAlertsCount = openAlertsCount
                            )
                        },
                        contentWindowInsets = WindowInsets(0, 0, 0, 0)
                    ) { innerPadding ->
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(innerPadding)
                        ) {
                            when (currentTab) {
                                AppTab.DASHBOARD -> DashboardScreen(
                                    user = user,
                                    projects = projects,
                                    activeProjectId = activeProjectId,
                                    receipts = receipts,
                                    alertsCount = openAlertsCount,
                                    onSelectProject = { viewModel.selectProject(it) },
                                    onNavigateTab = { viewModel.selectTab(it) },
                                    onOpenNewProjectModal = { viewModel.setShowNewProjectModal(true) },
                                    onOpenUploadModal = { viewModel.setShowUploadModal(true) }
                                )

                                AppTab.RECIBO -> ReceiptScreen(
                                    receipts = receipts,
                                    selectedReceiptId = selectedReceiptId,
                                    onSelectReceipt = { viewModel.selectReceipt(it) },
                                    onApproveReceipt = { viewModel.approveReceipt(it) },
                                    onReportReceipt = { id, reason -> viewModel.reportReceipt(id, reason) },
                                    onRejectReceipt = { viewModel.rejectReceipt(it) },
                                    onAddComment = { id, text -> viewModel.addComment(id, text) },
                                    onOpenUploadModal = { viewModel.setShowUploadModal(true) },
                                    onToast = { viewModel.showToast(it) }
                                )

                                AppTab.AUDITAR -> AuditScreen(
                                    alerts = alerts,
                                    activeFilter = auditFilter,
                                    rules = auditRules,
                                    onFilterChange = { viewModel.setAuditFilter(it) },
                                    onResolveAlert = { viewModel.resolveAlert(it) },
                                    onDismissAlert = { viewModel.dismissAlert(it) },
                                    onUpdateRules = { viewModel.updateRules(it) },
                                    onViewReceipt = { viewModel.selectReceipt(it) }
                                )

                                AppTab.ASSISTENTE -> AssistantScreen(
                                    messages = assistantMessages,
                                    projects = projects,
                                    activeProjectId = activeProjectId,
                                    onSelectProject = { viewModel.selectProject(it) },
                                    onSendMessage = { query, channel -> viewModel.sendAssistantQuery(query, channel) },
                                    onToast = { viewModel.showToast(it) }
                                )

                                AppTab.CONQUISTAS -> GamificationScreen(
                                    user = user,
                                    challenges = challenges,
                                    badges = badges,
                                    rewards = rewards,
                                    ranking = ranking,
                                    onToast = { viewModel.showToast(it) }
                                )

                                AppTab.PERFIL -> ProfileScreen(
                                    user = user,
                                    onSaveProfile = { name, role, phone, pixKey, pixType, profDoc, sig, nicheId ->
                                        viewModel.updateProfile(name, role, phone, pixKey, pixType, profDoc, sig, nicheId)
                                    },
                                    onOpenLegalDoc = { viewModel.openLegalDoc(it) },
                                    onLogout = { viewModel.logout() }
                                )
                            }

                            // Modals
                            if (showNewProjectModal) {
                                NewProjectDialog(
                                    onDismiss = { viewModel.setShowNewProjectModal(false) },
                                    onConfirm = { name, client, category, budget ->
                                        viewModel.createProject(name, client, category, budget)
                                    }
                                )
                            }

                            if (showUploadModal) {
                                AnalyzeReceiptDialog(
                                    onDismiss = { viewModel.setShowUploadModal(false) },
                                    onAnalyze = { supplier, cnpj, amount, isScheduled, category, notes ->
                                        viewModel.analyzeNewReceipt(supplier, cnpj, amount, isScheduled, category, notes)
                                    }
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
