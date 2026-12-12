package br.com.auditaobra.app.data.model

enum class LegalDocType(
    val title: String,
    val url: String,
    val updatedLabel: String
) {
    PRIVACY_POLICY(
        title = "Política de Privacidade",
        url = "https://audit-mu-six.vercel.app/politica-de-privacidade",
        updatedLabel = "Atualizada em 11 de dezembro de 2026"
    ),
    TERMS_OF_USE(
        title = "Termos de Uso",
        url = "https://audit-mu-six.vercel.app/termos-de-uso",
        updatedLabel = "Atualizado em 11 de dezembro de 2026"
    )
}

data class LegalSection(
    val number: String,
    val title: String,
    val body: String
)

object LegalContentCatalog {
    const val APP_NAME = "AuditaObra — Copiloto de Obra & Imóvel"
    const val PRIMARY_DOMAIN = "https://audit-mu-six.vercel.app"
    const val CONTACT_EMAIL = "luiscastropess@gmail.com"

    val privacyPolicySections: List<LegalSection> = listOf(
        LegalSection(
            number = "1",
            title = "Identificação do Controlador e Escopo",
            body = "Esta Política de Privacidade descreve como o aplicativo e plataforma web $APP_NAME, hospedado sob o domínio principal $PRIMARY_DOMAIN, coleta, utiliza, armazena e protege os dados pessoais de seus usuários, em conformidade com a Lei Geral de Proteção de Dados (LGPD — Lei nº 13.709/2018), com os requisitos do Google Cloud Platform (OAuth 2.0) e com a Política de Dados de Usuário dos Serviços de API do Google.\n\nControlador e Encarregado pelo Tratamento de Dados (DPO): equipe AuditaObra • Contato oficial: $CONTACT_EMAIL."
        ),
        LegalSection(
            number = "2",
            title = "Dados Coletados e Permissões do Dispositivo",
            body = "Coletamos apenas os dados estritamente necessários para operar as funcionalidades de auditoria financeira e perícia de obras:\n\n" +
                "• Dados de Identificação e Autenticação (Google OAuth / Cadastro): nome completo, endereço de e-mail, foto de perfil e identificador único de conta (UID) fornecidos mediante seu consentimento ao entrar com a Conta Google ou cadastro direto.\n" +
                "• Dados Profissionais e de Projetos: telefone/WhatsApp comercial, nome da empresa/organização, segmento de atuação, registro profissional (CAU, CREA, CRECI, CRA, CRM ou equivalente), chave PIX para identificação cadastral, nome de obras, clientes e orçamentos previstos.\n" +
                "• Documentos Fiscais e Comprovantes: arquivos PDF, XML, imagens ou textos de notas fiscais, recibos e comprovantes PIX enviados voluntariamente pelo usuário para auditoria forense.\n" +
                "• Permissões de Hardware (Android): Acesso à Câmera (para digitalização de notas fiscais e comprovantes), Microfone/Áudio (para ditado de observações técnicas no assistente) e Rede/Internet (para sincronização segura e verificação fiscal). O acesso a arquivos/fotos utiliza o Seletor de Fotos nativo do Android sem exigir acesso irrestrito ao armazenamento."
        ),
        LegalSection(
            number = "3",
            title = "Uso de Dados do Google Cloud e APIs do Google (Limited Use)",
            body = "Quando você autentica sua conta utilizando os serviços do Google Cloud / Google Sign-In:\n\n" +
                "• O uso e a transferência pelo $APP_NAME de informações recebidas das APIs do Google aderem integralmente à Google API Services User Data Policy, incluindo os requisitos de Uso Limitado (Limited Use).\n" +
                "• Os dados da sua Conta Google (nome, e-mail e avatar) são utilizados exclusivamente para autenticar sua sessão, identificar o autor de laudos periciais e sincronizar seus projetos no aplicativo.\n" +
                "• Não vendemos, alugamos ou compartilhamos dados de usuários do Google com corretores de dados, redes de anúncios ou terceiros para fins publicitários.\n" +
                "• Não utilizamos dados pessoais obtidos via APIs do Google para treinar modelos públicos ou generalistas de inteligência artificial."
        ),
        LegalSection(
            number = "4",
            title = "Processamento Forense por Inteligência Artificial",
            body = "Os recibos, notas fiscais e comprovantes PIX submetidos são processados por motores automatizados de extração e análise forense para:\n\n" +
                "• Identificar comprovantes de PIX agendados (não liquidados) e possíveis adulterações;\n" +
                "• Validar CNPJ/CPF e compatibilidade de CNAE junto a bases cadastrais;\n" +
                "• Comparar preços unitários com referenciais de mercado (como tabela SINAPI);\n" +
                "• Gerar minutas de comunicação e laudos periciais solicitados pelo usuário.\n\n" +
                "Os documentos enviados são tratados em ambiente isolado por conta de usuário, utilizando assinatura criptográfica SHA-256 para comprovação de integridade."
        ),
        LegalSection(
            number = "5",
            title = "Armazenamento, Segurança e Compartilhamento",
            body = "• Infraestrutura: utilizamos provedores em nuvem com criptografia em trânsito (TLS/HTTPS) e em repouso (Google Cloud / Firebase e armazenamento de objetos compatível com S3).\n" +
                "• Compartilhamento: seus dados não são compartilhados com terceiros, exceto (i) operadores de infraestrutura em nuvem estritamente necessários ao funcionamento do serviço sob obrigações de confidencialidade, (ii) quando você exporta ou copia manualmente um laudo para enviar a fornecedores ou clientes, ou (iii) por determinação legal ou judicial.\n" +
                "• Retenção: mantemos seus dados enquanto sua conta estiver ativa ou pelo prazo necessário para prestação de contas e cumprimento de obrigações legais."
        ),
        LegalSection(
            number = "6",
            title = "Direitos do Titular (LGPD) e Revogação de Acesso",
            body = "Nos termos do Art. 18 da LGPD, você pode a qualquer momento solicitar:\n" +
                "• Confirmação da existência de tratamento e acesso completo aos seus dados;\n" +
                "• Correção de dados incompletos, inexatos ou desatualizados diretamente na aba Perfil;\n" +
                "• Portabilidade ou exclusão definitiva da conta e dos documentos associados.\n\n" +
                "Para revogar permissões concedidas via Google OAuth, acesse as configurações da sua Conta Google (Segurança > Acesso de terceiros). Para solicitações de privacidade ou exclusão de dados, envie e-mail para $CONTACT_EMAIL."
        ),
        LegalSection(
            number = "7",
            title = "Alterações e Contato",
            body = "Esta Política de Privacidade pode ser atualizada periodicamente para refletir melhorias no aplicativo ou exigências regulatórias. A versão vigente estará sempre disponível em $PRIMARY_DOMAIN/politica-de-privacidade e dentro do aplicativo.\n\nDúvidas ou solicitações: $CONTACT_EMAIL"
        )
    )

    val termsOfUseSections: List<LegalSection> = listOf(
        LegalSection(
            number = "1",
            title = "Aceitação dos Termos e Objeto",
            body = "Ao acessar ou utilizar o aplicativo Android e a plataforma web $APP_NAME (disponível em $PRIMARY_DOMAIN), você concorda integralmente com estes Termos de Uso e com a Política de Privacidade.\n\nO $APP_NAME é uma ferramenta de copilotagem financeira, organização de prestação de contas e auditoria preventiva apoiada por inteligência artificial voltada para gestão de obras, imóveis, condomínios, eventos, frotas, agronegócio, clínicas, curadoria e projetos."
        ),
        LegalSection(
            number = "2",
            title = "Cadastro, Autenticação e Responsabilidade da Conta",
            body = "• O acesso pode ser realizado por meio de autenticação Google (OAuth 2.0), código de verificação ou cadastro profissional.\n" +
                "• Você declara que as informações fornecidas (nome, e-mail, CNPJ/CPF e registros profissionais como CAU, CREA ou CRECI) são verdadeiras e atualizadas.\n" +
                "• Você é o único responsável pela guarda de suas credenciais de acesso e por todas as ações realizadas em sua conta, incluindo aprovações, contestações ou glosas de comprovantes."
        ),
        LegalSection(
            number = "3",
            title = "Natureza Auxiliar da Auditoria e Isenção Técnica",
            body = "• Os scores de autenticidade, alertas de PIX agendado, verificações de CNAE e comparativos de preço (ex.: referência SINAPI) gerados pelo motor de IA têm caráter informativo e de apoio à decisão.\n" +
                "• O $APP_NAME não substitui a análise contábil, jurídica, fiscal ou a responsabilidade técnica legal de engenheiros, arquitetos, síndicos, auditores ou advogados habilitados.\n" +
                "• Cabe exclusivamente ao usuário conferir os comprovantes bancários originais em seu extrato oficial antes de liberar pagamentos, mercadorias ou assinar medições definitivas."
        ),
        LegalSection(
            number = "4",
            title = "Uso Aceitável e Condutas Proibidas",
            body = "Ao utilizar o $APP_NAME, é expressamente proibido:\n" +
                "• Enviar documentos ilícitos, adulterados com intuito fraudulento ou pertencentes a terceiros sem autorização;\n" +
                "• Tentar contornar mecanismos de segurança, autenticação OAuth, regras de acesso ou realizar engenharia reversa do aplicativo e de suas APIs;\n" +
                "• Utilizar o sistema para disparo de spam, assédio a fornecedores ou violação de sigilo comercial."
        ),
        LegalSection(
            number = "5",
            title = "Propriedade Intelectual e Conteúdo do Usuário",
            body = "• Todo o software, design, marcas, logotipos, fluxos de auditoria forense e modelos de texto pertencem ao $APP_NAME e são protegidos pela legislação de propriedade intelectual.\n" +
                "• Os documentos fiscais, fotos, anotações e relatórios inseridos pelo usuário continuam sendo de titularidade do usuário, que concede ao aplicativo licença restrita apenas para processá-los, exibi-los e gerar os laudos solicitados."
        ),
        LegalSection(
            number = "6",
            title = "Disponibilidade, Suspensão e Encerramento",
            body = "Empregamos boas práticas de engenharia em nuvem para manter o serviço disponível, podendo realizar manutenções programadas ou atualizações sem aviso prévio quando necessário para segurança. O usuário pode encerrar sua conta a qualquer momento ou solicitar remoção completa pelo e-mail $CONTACT_EMAIL."
        ),
        LegalSection(
            number = "7",
            title = "Legislação Aplicável e Foro",
            body = "Estes Termos de Uso são regidos pelas leis da República Federativa do Brasil, em especial pelo Código Civil, Código de Defesa do Consumidor (quando aplicável), Marco Civil da Internet (Lei nº 12.965/2014) e LGPD (Lei nº 13.709/2018).\n\nPara dirimir quaisquer controvérsias decorrentes deste instrumento, fica eleito o foro do domicílio do usuário ou da sede do controlador na forma da lei.\n\nContato oficial: $CONTACT_EMAIL • Domínio: $PRIMARY_DOMAIN"
        )
    )

    fun formatAsPlainText(type: LegalDocType): String {
        val sections = if (type == LegalDocType.PRIVACY_POLICY) privacyPolicySections else termsOfUseSections
        return buildString {
            appendLine("${type.title.uppercase()} — $APP_NAME")
            appendLine("Domínio oficial: $PRIMARY_DOMAIN")
            appendLine("URL canônica: ${type.url}")
            appendLine(type.updatedLabel)
            appendLine("Contato: $CONTACT_EMAIL")
            appendLine()
            sections.forEach { sec ->
                appendLine("${sec.number}. ${sec.title}")
                appendLine(sec.body)
                appendLine()
            }
        }
    }
}
