package br.com.auditaobra.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import br.com.auditaobra.app.data.model.*
import br.com.auditaobra.app.ui.theme.*

@Composable
fun GamificationScreen(
    user: AuthUser?,
    challenges: List<ChallengeItem>,
    badges: List<BadgeItem>,
    rewards: List<RewardItem>,
    ranking: List<RankingItem>,
    onToast: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    val scrollState = rememberScrollState()

    val level = user?.level ?: 4
    val xpTotal = user?.xpTotal ?: 1850
    val levelXp = user?.levelXp ?: 350
    val nextXp = user?.nextLevelXp ?: 500
    val streakDays = user?.streakDays ?: 12
    val hoursSaved = user?.hoursSaved ?: 34

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(AppBg)
            .verticalScroll(scrollState)
            .padding(bottom = 24.dp)
    ) {
        // Hero Level Card
        Surface(
            color = SlateDark,
            modifier = Modifier.fillMaxWidth()
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(HeroGradient)
                    .padding(20.dp)
            ) {
                Column {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column {
                            Surface(
                                shape = RoundedCornerShape(8.dp),
                                color = Color(0x33F59E0B)
                            ) {
                                Text(
                                    text = "NÍVEL $level • AUDITOR SENIOR",
                                    color = GoldAccent,
                                    fontWeight = FontWeight.ExtraBold,
                                    fontSize = 11.sp,
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                )
                            }
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(
                                text = "$xpTotal XP Acumulados",
                                style = MaterialTheme.typography.headlineMedium.copy(
                                    fontWeight = FontWeight.ExtraBold,
                                    color = Color.White
                                )
                            )
                        }

                        // Streak chip
                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = Color(0x3300B894)
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                            ) {
                                Text(text = "🔥", fontSize = 16.sp)
                                Spacer(modifier = Modifier.width(4.dp))
                                Text(
                                    text = "$streakDays dias",
                                    color = Color.White,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 12.sp
                                )
                            }
                        }
                    }

                    Spacer(modifier = Modifier.height(14.dp))

                    // Progress to next level
                    val progress = (levelXp.toFloat() / nextXp.toFloat()).coerceIn(0f, 1f)
                    LinearProgressIndicator(
                        progress = { progress },
                        color = GoldAccent,
                        trackColor = Color(0x33FFFFFF),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(8.dp)
                            .clip(RoundedCornerShape(4.dp))
                    )

                    Spacer(modifier = Modifier.height(8.dp))

                    Row(
                        horizontalArrangement = Arrangement.SpaceBetween,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(
                            text = "$levelXp / $nextXp XP para o Nível ${level + 1}",
                            color = SlateMuted,
                            fontSize = 11.sp
                        )
                        Text(
                            text = "Economizou $hoursSaved horas em planilhas",
                            color = EmeraldBrand,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Medium
                        )
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(16.dp))

        // Active Challenges
        Text(
            text = "DESAFIOS DO MÊS",
            style = MaterialTheme.typography.labelSmall.copy(
                color = SlateMuted,
                fontWeight = FontWeight.Bold
            ),
            modifier = Modifier.padding(horizontal = 16.dp)
        )

        Spacer(modifier = Modifier.height(10.dp))

        Column(
            verticalArrangement = Arrangement.spacedBy(10.dp),
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
        ) {
            challenges.forEach { ch ->
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = CardBg,
                    shadowElevation = 2.dp,
                    border = ButtonDefaults.outlinedButtonBorder.copy(brush = androidx.compose.ui.graphics.SolidColor(BorderSubtle)),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(text = ch.emoji, fontSize = 20.sp)
                                Spacer(modifier = Modifier.width(8.dp))
                                Column {
                                    Text(
                                        text = ch.title,
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 13.sp,
                                        color = SlateDark
                                    )
                                    Text(
                                        text = ch.desc,
                                        fontSize = 11.sp,
                                        color = SlateMuted
                                    )
                                }
                            }

                            Text(
                                text = "${ch.current}/${ch.target}",
                                fontWeight = FontWeight.ExtraBold,
                                color = EmeraldDeep,
                                fontSize = 12.sp
                            )
                        }

                        Spacer(modifier = Modifier.height(10.dp))

                        val chProgress = (ch.current.toFloat() / ch.target.toFloat()).coerceIn(0f, 1f)
                        LinearProgressIndicator(
                            progress = { chProgress },
                            color = EmeraldDeep,
                            trackColor = AppBg,
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(6.dp)
                                .clip(RoundedCornerShape(3.dp))
                        )

                        Spacer(modifier = Modifier.height(6.dp))

                        Text(
                            text = "Recompensa: ${ch.rewardText}",
                            color = GoldAccent,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(20.dp))

        // Badges Section
        Text(
            text = "MEDALHAS & DISTINÇÕES",
            style = MaterialTheme.typography.labelSmall.copy(
                color = SlateMuted,
                fontWeight = FontWeight.Bold
            ),
            modifier = Modifier.padding(horizontal = 16.dp)
        )

        Spacer(modifier = Modifier.height(10.dp))

        LazyRow(
            contentPadding = PaddingValues(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            items(badges) { badge ->
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = CardBg,
                    shadowElevation = 2.dp,
                    border = ButtonDefaults.outlinedButtonBorder.copy(brush = androidx.compose.ui.graphics.SolidColor(BorderSubtle)),
                    modifier = Modifier.width(160.dp)
                ) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        modifier = Modifier.padding(14.dp)
                    ) {
                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier
                                .size(44.dp)
                                .clip(CircleShape)
                                .background(
                                    if (badge.unlocked) Color(0x22F59E0B) else Color(0x140F172A)
                                )
                        ) {
                            Icon(
                                imageVector = if (badge.unlocked) Icons.Default.MilitaryTech else Icons.Default.Lock,
                                contentDescription = null,
                                tint = if (badge.unlocked) GoldAccent else SlateMuted,
                                modifier = Modifier.size(24.dp)
                            )
                        }

                        Spacer(modifier = Modifier.height(8.dp))

                        Text(
                            text = badge.title,
                            fontWeight = FontWeight.Bold,
                            fontSize = 12.sp,
                            color = SlateDark
                        )

                        Text(
                            text = badge.desc,
                            fontSize = 10.sp,
                            color = SlateMuted,
                            lineHeight = 14.sp
                        )

                        Spacer(modifier = Modifier.height(8.dp))

                        Surface(
                            shape = RoundedCornerShape(6.dp),
                            color = if (badge.unlocked) StatusGreenBg else AppBg
                        ) {
                            Text(
                                text = badge.statusLabel,
                                color = if (badge.unlocked) StatusGreen else SlateMuted,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp)
                            )
                        }
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(20.dp))

        // Ranking Table
        Text(
            text = "RANKING DE CONFORMIDADE",
            style = MaterialTheme.typography.labelSmall.copy(
                color = SlateMuted,
                fontWeight = FontWeight.Bold
            ),
            modifier = Modifier.padding(horizontal = 16.dp)
        )

        Spacer(modifier = Modifier.height(10.dp))

        Surface(
            shape = RoundedCornerShape(18.dp),
            color = CardBg,
            shadowElevation = 2.dp,
            border = ButtonDefaults.outlinedButtonBorder.copy(brush = androidx.compose.ui.graphics.SolidColor(BorderSubtle)),
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
        ) {
            Column(modifier = Modifier.padding(14.dp)) {
                ranking.forEachIndexed { index, item ->
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(
                                if (item.isCurrentUser) Color(0x1A00B894) else Color.Transparent,
                                shape = RoundedCornerShape(8.dp)
                            )
                            .padding(vertical = 8.dp, horizontal = 6.dp)
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                text = when (item.medal) {
                                    "gold" -> "🥇"
                                    "silver" -> "🥈"
                                    "bronze" -> "🥉"
                                    else -> "#${item.position}"
                                },
                                fontWeight = FontWeight.Bold,
                                fontSize = 14.sp,
                                modifier = Modifier.width(30.dp)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            Column {
                                Text(
                                    text = item.name,
                                    fontWeight = if (item.isCurrentUser) FontWeight.Bold else FontWeight.Medium,
                                    fontSize = 13.sp,
                                    color = if (item.isCurrentUser) EmeraldDeep else SlateDark
                                )
                                Text(
                                    text = "${item.streak} dias de ofensiva",
                                    fontSize = 11.sp,
                                    color = SlateMuted
                                )
                            }
                        }

                        Text(
                            text = "${item.xp} XP",
                            fontWeight = FontWeight.ExtraBold,
                            color = SlateDark,
                            fontSize = 13.sp
                        )
                    }

                    if (index < ranking.lastIndex) {
                        HorizontalDivider(color = BorderSubtle)
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(20.dp))

        // Rewards Section
        Text(
            text = "RECOMPENSAS DESBLOQUEÁVEIS",
            style = MaterialTheme.typography.labelSmall.copy(
                color = SlateMuted,
                fontWeight = FontWeight.Bold
            ),
            modifier = Modifier.padding(horizontal = 16.dp)
        )

        Spacer(modifier = Modifier.height(10.dp))

        Column(
            verticalArrangement = Arrangement.spacedBy(10.dp),
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
        ) {
            rewards.forEach { rew ->
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = CardBg,
                    border = ButtonDefaults.outlinedButtonBorder.copy(brush = androidx.compose.ui.graphics.SolidColor(BorderSubtle)),
                    shadowElevation = 2.dp,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.padding(14.dp)
                    ) {
                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier
                                .size(40.dp)
                                .clip(CircleShape)
                                .background(if (rew.unlocked) StatusGreenBg else AppBg)
                        ) {
                            Icon(
                                imageVector = if (rew.unlocked) Icons.Default.DownloadDone else Icons.Default.Lock,
                                contentDescription = null,
                                tint = if (rew.unlocked) StatusGreen else SlateMuted,
                                modifier = Modifier.size(20.dp)
                            )
                        }

                        Spacer(modifier = Modifier.width(12.dp))

                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = rew.title,
                                fontWeight = FontWeight.Bold,
                                fontSize = 13.sp,
                                color = SlateDark
                            )
                            Text(
                                text = rew.desc,
                                fontSize = 11.sp,
                                color = SlateMuted
                            )
                        }

                        Spacer(modifier = Modifier.width(8.dp))

                        if (rew.unlocked) {
                            Button(
                                onClick = { onToast("Download iniciado: ${rew.title}") },
                                shape = RoundedCornerShape(10.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = EmeraldDeep),
                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp)
                            ) {
                                Text("Baixar", fontSize = 11.sp, fontWeight = FontWeight.Bold)
                            }
                        } else {
                            Text(
                                text = "${rew.progress}%",
                                color = SlateMuted,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    }
                }
            }
        }
    }
}
