package br.com.auditaobra.app.ui.components

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import br.com.auditaobra.app.ui.theme.*

@Composable
fun NewProjectDialog(
    onDismiss: () -> Unit,
    onConfirm: (name: String, client: String, category: String, budget: Double) -> Unit
) {
    var name by remember { mutableStateOf("") }
    var client by remember { mutableStateOf("") }
    var category by remember { mutableStateOf("Reforma Geral") }
    var budgetStr by remember { mutableStateOf("120000") }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Text(
                text = "Cadastrar Nova Obra / Projeto",
                fontWeight = FontWeight.Bold,
                fontSize = 18.sp,
                color = SlateDark
            )
        },
        text = {
            Column(
                verticalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("Nome da Obra") },
                    placeholder = { Text("Ex: Reforma Residencial 204") },
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("dialog_new_project_name_input")
                )

                OutlinedTextField(
                    value = client,
                    onValueChange = { client = it },
                    label = { Text("Cliente / Proprietário") },
                    placeholder = { Text("Ex: Dra. Mariana") },
                    modifier = Modifier.fillMaxWidth()
                )

                OutlinedTextField(
                    value = category,
                    onValueChange = { category = it },
                    label = { Text("Categoria / Escopo") },
                    modifier = Modifier.fillMaxWidth()
                )

                OutlinedTextField(
                    value = budgetStr,
                    onValueChange = { budgetStr = it },
                    label = { Text("Orçamento Previsto (R$)") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.fillMaxWidth()
                )
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    val budget = budgetStr.toDoubleOrNull() ?: 50000.0
                    onConfirm(name, client, category, budget)
                },
                colors = ButtonDefaults.buttonColors(containerColor = EmeraldDeep),
                modifier = Modifier.testTag("dialog_confirm_new_project_button")
            ) {
                Text("Cadastrar Obra", fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancelar", color = SlateMuted)
            }
        },
        shape = RoundedCornerShape(20.dp),
        containerColor = CardBg
    )
}

@Composable
fun AnalyzeReceiptDialog(
    onDismiss: () -> Unit,
    onAnalyze: (supplier: String, cnpj: String, amount: Double, isScheduled: Boolean, category: String, notes: String) -> Unit
) {
    var supplier by remember { mutableStateOf("Depósito Central de Materiais Ltda") }
    var cnpj by remember { mutableStateOf("12.345.678/0001-90") }
    var amountStr by remember { mutableStateOf("4850.00") }
    var isScheduled by remember { mutableStateOf(false) }
    var category by remember { mutableStateOf("Material Elétrico") }
    var notes by remember { mutableStateOf("Cabos flexíveis 4mm e conexões para quadro geral.") }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = {
            Column {
                Text(
                    text = "Perícia de Recibo / PIX",
                    fontWeight = FontWeight.Bold,
                    fontSize = 18.sp,
                    color = SlateDark
                )
                Text(
                    text = "O motor forense IA auditará autenticidade e tabela de preços",
                    fontSize = 12.sp,
                    color = EmeraldDeep
                )
            }
        },
        text = {
            Column(
                verticalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                OutlinedTextField(
                    value = supplier,
                    onValueChange = { supplier = it },
                    label = { Text("Nome do Fornecedor / Favorecido") },
                    modifier = Modifier.fillMaxWidth()
                )

                OutlinedTextField(
                    value = cnpj,
                    onValueChange = { cnpj = it },
                    label = { Text("CNPJ / Chave PIX") },
                    modifier = Modifier.fillMaxWidth()
                )

                OutlinedTextField(
                    value = amountStr,
                    onValueChange = { amountStr = it },
                    label = { Text("Valor Total (R$)") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("dialog_analyze_receipt_amount_input")
                )

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Checkbox(
                        checked = isScheduled,
                        onCheckedChange = { isScheduled = it },
                        colors = CheckboxDefaults.colors(checkedColor = StatusOrange)
                    )
                    Spacer(modifier = Modifier.width(4.dp))
                    Text(
                        text = "Comprovante de PIX AGENDADO (teste de risco)",
                        fontSize = 12.sp,
                        color = if (isScheduled) StatusOrange else SlateDark,
                        fontWeight = if (isScheduled) FontWeight.Bold else FontWeight.Normal
                    )
                }

                OutlinedTextField(
                    value = notes,
                    onValueChange = { notes = it },
                    label = { Text("Descrição dos Itens / Observações") },
                    modifier = Modifier.fillMaxWidth()
                )
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    val amount = amountStr.toDoubleOrNull() ?: 0.0
                    onAnalyze(supplier, cnpj, amount, isScheduled, category, notes)
                },
                colors = ButtonDefaults.buttonColors(containerColor = EmeraldDeep),
                modifier = Modifier.testTag("dialog_confirm_analyze_button")
            ) {
                Text("Executar Perícia IA", fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Cancelar", color = SlateMuted)
            }
        },
        shape = RoundedCornerShape(20.dp),
        containerColor = CardBg
    )
}
