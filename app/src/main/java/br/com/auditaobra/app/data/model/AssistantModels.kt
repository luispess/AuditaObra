package br.com.auditaobra.app.data.model

data class AssistantPromptPreset(
    val id: String,
    val title: String,
    val icon: String,
    val description: String,
    val promptTemplate: String
)

data class AssistantMessage(
    val id: String,
    val title: String,
    val bodyText: String,
    val channel: String,
    val timestamp: String,
    val isUser: Boolean = false
)
