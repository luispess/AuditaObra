package br.com.auditaobra.app.data.model

data class ChallengeItem(
    val id: String,
    val emoji: String,
    val title: String,
    val desc: String,
    val rewardText: String,
    val current: Int,
    val target: Int,
    val completed: Boolean,
    val barColor: String
)

data class BadgeItem(
    val id: String,
    val title: String,
    val desc: String,
    val icon: String,
    val color: String,
    val unlocked: Boolean,
    val statusLabel: String
)

data class RewardItem(
    val id: String,
    val theme: String,
    val icon: String,
    val title: String,
    val desc: String,
    val unlocked: Boolean,
    val progress: Int = 100
)

data class RankingItem(
    val position: Int,
    val name: String,
    val xp: Int,
    val streak: Int,
    val isCurrentUser: Boolean,
    val medal: String
)
