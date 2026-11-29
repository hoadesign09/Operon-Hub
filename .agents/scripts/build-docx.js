const fs = require("fs");
const path = require("path");
const {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  ImageRun,
  AlignmentType,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
  ShadingType,
  Header,
  Footer,
  PageNumber,
  PageBreak,
  VerticalAlign,
  LevelFormat,
} = require("docx");

const THEME = {
  font: "Segoe UI",
  navyDark: "0F172A",     // Slate Navy đậm (dải trang bìa & điểm nhấn cao cấp)
  primary: "1E3A8A",      // Xanh Navy doanh nghiệp (Heading 1 & Header bảng)
  primaryLight: "EFF6FF", // Nền xanh nhạt
  secondary: "1D4ED8",    // Xanh tiêu đề cấp 2
  accent: "2563EB",       // Xanh nhấn viền
  text: "1F2937",         // Xám than dễ đọc
  muted: "64748B",        // Xám ghi chú tinh tế
  border: "CBD5E1",       // Viền bảng mảnh
  borderLight: "E2E8F0",  // Viền ngăn nhẹ
  rowAlt: "F8FAFC",       // Nền dòng bảng xen kẽ
  labelBg: "F1F5F9",      // Nền cột nhãn bảng thông tin
  successBg: "ECFDF5",    // Nền hộp kết quả mong đợi
  successBorder: "059669",
  successTitle: "065F46",
  roleBg: "EFF6FF",       // Nền thẻ phân loại vai trò
  roleBorder: "1D4ED8",
  roleText: "1E40AF",
  flowStepColors: [
    { bg: "EFF6FF", border: "2563EB", title: "1E3A8A" }, // Bước 1 - Xanh dương
    { bg: "EEF2FF", border: "4F46E5", title: "3730A3" }, // Bước 2 - Indigo
    { bg: "FFFBEB", border: "D97706", title: "92400E" }, // Bước 3 - Hổ phách
    { bg: "F0FDFA", border: "0D9488", title: "115E59" }, // Bước 4 - Teal
    { bg: "ECFDF5", border: "059669", title: "065F46" }, // Bước 5 - Xanh ngọc
    { bg: "F8FAFC", border: "475569", title: "1E293B" }, // Bước 6 - Slate
  ],
  callouts: {
    info: { bg: "EFF6FF", border: "2563EB", titleColor: "1E40AF", defaultTitle: "Thông tin bổ sung", icon: "ℹ" },
    tip: { bg: "ECFDF5", border: "059669", titleColor: "065F46", defaultTitle: "Mẹo thao tác nhanh", icon: "★" },
    warning: { bg: "FFFBEB", border: "D97706", titleColor: "92400E", defaultTitle: "Lưu ý quan trọng", icon: "▲" },
    role: { bg: "F5F3FF", border: "6D28D9", titleColor: "5B21B6", defaultTitle: "Phạm vi vai trò", icon: "◆" },
  },
};

const A4_PAGE = {
  width: 11906,  // 210mm
  height: 16838, // 297mm
  margin: { top: 1080, bottom: 1080, left: 1080, right: 1080 }, // Lề cân đối ~1.9cm giúp bảng & sơ đồ thoáng đẹp
};

const NO_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  bottom: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  insideHorizontal: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
  insideVertical: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
};

function getArg(flag, fallback) {
  const idx = process.argv.indexOf(flag);
  return idx !== -1 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

// Chuyển chuỗi có **in đậm** thành mảng TextRun
function parseRichText(text, baseOptions = {}) {
  const parts = String(text || "").split(/(\*\*.*?\*\*)/g);
  return parts
    .filter((p) => p.length > 0)
    .map((part) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        return new TextRun({
          text: part.slice(2, -2),
          bold: true,
          font: THEME.font,
          size: 20,
          color: THEME.navyDark,
          ...baseOptions,
        });
      }
      return new TextRun({
        text: part,
        font: THEME.font,
        size: 20,
        color: THEME.text,
        ...baseOptions,
      });
    });
}

function getPngDimensions(buffer) {
  if (buffer.length >= 24 && buffer.readUInt32BE(0) === 0x89504e47) {
    return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
  }
  return { width: 1366, height: 768 };
}

function fitToPage(origW, origH, maxWidth = 560) {
  const width = Math.min(origW, maxWidth);
  const height = Math.round((origH * width) / origW);
  return { width, height };
}

function buildStyledTable(headers = [], rows = [], options = {}) {
  const { colWidths, firstColBold = false, fontSize = 18 } = options;
  const tableRows = [];

  if (headers.length > 0) {
    tableRows.push(
      new TableRow({
        tableHeader: true,
        cantSplit: true,
        children: headers.map((h, cIdx) => {
          const cellOpts = {
            shading: { type: ShadingType.CLEAR, fill: THEME.primary, color: "auto" },
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 95, bottom: 95, left: 120, right: 120 },
            children: [
              new Paragraph({
                spacing: { line: 245 },
                children: [
                  new TextRun({
                    text: String(h),
                    bold: true,
                    color: "FFFFFF",
                    font: THEME.font,
                    size: fontSize,
                  }),
                ],
              }),
            ],
          };
          if (Array.isArray(colWidths) && colWidths[cIdx]) {
            cellOpts.width = { size: colWidths[cIdx], type: WidthType.PERCENTAGE };
          }
          return new TableCell(cellOpts);
        }),
      })
    );
  }

  rows.forEach((row, rIdx) => {
    const fill = rIdx % 2 === 1 ? THEME.rowAlt : "FFFFFF";
    tableRows.push(
      new TableRow({
        cantSplit: true,
        children: row.map((cell, cIdx) => {
          const isLabelCol = firstColBold && cIdx === 0;
          const cellOpts = {
            shading: {
              type: ShadingType.CLEAR,
              fill: isLabelCol ? THEME.labelBg : fill,
              color: "auto",
            },
            verticalAlign: VerticalAlign.TOP,
            margins: { top: 80, bottom: 80, left: 120, right: 120 },
            children: String(cell || "")
              .split(/\r?\n/)
              .map((line, lIdx, arr) =>
                new Paragraph({
                  spacing: { after: lIdx < arr.length - 1 ? 55 : 0, line: 255 },
                  children: parseRichText(line, {
                    size: fontSize,
                    ...(isLabelCol ? { bold: true, color: THEME.navyDark } : {}),
                  }),
                })
              ),
          };
          if (Array.isArray(colWidths) && colWidths[cIdx]) {
            cellOpts.width = { size: colWidths[cIdx], type: WidthType.PERCENTAGE };
          }
          return new TableCell(cellOpts);
        }),
      })
    );
  });

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 6, color: THEME.primary },
      bottom: { style: BorderStyle.SINGLE, size: 6, color: THEME.primary },
      left: { style: BorderStyle.SINGLE, size: 4, color: THEME.border },
      right: { style: BorderStyle.SINGLE, size: 4, color: THEME.border },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: THEME.borderLight },
      insideVertical: { style: BorderStyle.SINGLE, size: 4, color: THEME.borderLight },
    },
    rows: tableRows,
  });
}

// Sơ đồ luồng quy trình trực quan dạng hộp nối mũi tên ngang + nhánh ngoại lệ
function buildProcessFlowBox(flow) {
  const nodes = [];
  const steps = flow.steps || [];

  if (flow.title) {
    nodes.push(
      new Paragraph({
        keepNext: true,
        spacing: { before: 140, after: 80 },
        children: [
          new TextRun({
            text: `▸  ${flow.title}`,
            bold: true,
            color: THEME.primary,
            font: THEME.font,
            size: 21,
          }),
        ],
      })
    );
  }

  // Hàng sơ đồ các bước nối mũi tên ngang (tối đa 5 bước mỗi hàng, hoặc tự chia hàng)
  const chunkSize = steps.length <= 5 ? steps.length : Math.ceil(steps.length / 2);
  for (let start = 0; start < steps.length; start += chunkSize) {
    const slice = steps.slice(start, start + chunkSize);
    const arrowCount = Math.max(0, slice.length - 1);
    const arrowWidth = 4;
    const stepWidth = Math.floor((100 - arrowCount * arrowWidth) / slice.length);
    const cells = [];

    slice.forEach((st, idx) => {
      const globalIdx = start + idx;
      const palette = THEME.flowStepColors[globalIdx % THEME.flowStepColors.length];
      cells.push(
        new TableCell({
          width: { size: stepWidth, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, fill: palette.bg, color: "auto" },
          verticalAlign: VerticalAlign.TOP,
          borders: {
            top: { style: BorderStyle.SINGLE, size: 12, color: palette.border },
            bottom: { style: BorderStyle.SINGLE, size: 4, color: THEME.border },
            left: { style: BorderStyle.SINGLE, size: 4, color: THEME.border },
            right: { style: BorderStyle.SINGLE, size: 4, color: THEME.border },
          },
          margins: { top: 80, bottom: 80, left: 90, right: 90 },
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { after: 35 },
              children: [
                new TextRun({
                  text: st.stage || `Bước ${globalIdx + 1}`,
                  bold: true,
                  color: palette.title,
                  font: THEME.font,
                  size: 17,
                }),
              ],
            }),
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { after: 35 },
              children: [
                new TextRun({
                  text: st.actor || "",
                  bold: true,
                  color: THEME.navyDark,
                  font: THEME.font,
                  size: 16,
                }),
              ],
            }),
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { line: 225 },
              children: parseRichText(st.action || "", { size: 16, color: THEME.text }),
            }),
          ],
        })
      );

      if (idx < slice.length - 1) {
        cells.push(
          new TableCell({
            width: { size: arrowWidth, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            borders: NO_BORDERS,
            margins: { top: 0, bottom: 0, left: 0, right: 0 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: "→",
                    bold: true,
                    color: THEME.primary,
                    font: THEME.font,
                    size: 24,
                  }),
                ],
              }),
            ],
          })
        );
      }
    });

    nodes.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: NO_BORDERS,
        rows: [
          new TableRow({
            cantSplit: true,
            children: cells,
          }),
        ],
      })
    );
    nodes.push(new Paragraph({ spacing: { after: 70 } }));
  }

  // Ghi chú nhánh ngoại lệ (Từ chối / Bổ sung / Thu hồi)
  if (Array.isArray(flow.branches) && flow.branches.length > 0) {
    nodes.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: {
          top: { style: BorderStyle.SINGLE, size: 4, color: THEME.borderLight },
          bottom: { style: BorderStyle.SINGLE, size: 4, color: THEME.borderLight },
          right: { style: BorderStyle.SINGLE, size: 4, color: THEME.borderLight },
          left: { style: BorderStyle.SINGLE, size: 18, color: "64748B" },
        },
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                shading: { type: ShadingType.CLEAR, fill: "F8FAFC", color: "auto" },
                margins: { top: 75, bottom: 75, left: 140, right: 120 },
                children: [
                  new Paragraph({
                    spacing: { after: 40 },
                    children: [
                      new TextRun({
                        text: "Các nhánh xử lý ngoại lệ & trạng thái đặc biệt:",
                        bold: true,
                        color: THEME.navyDark,
                        font: THEME.font,
                        size: 18,
                      }),
                    ],
                  }),
                  ...flow.branches.map(
                    (br) =>
                      new Paragraph({
                        bullet: { level: 0 },
                        spacing: { after: 35, line: 240 },
                        children: parseRichText(br, { size: 17 }),
                      })
                  ),
                ],
              }),
            ],
          }),
        ],
      })
    );
    nodes.push(new Paragraph({ spacing: { after: 110 } }));
  }

  return nodes;
}

function buildCalloutBox(callout) {
  const cfg = THEME.callouts[callout.type] || THEME.callouts.info;
  const title = callout.title || cfg.defaultTitle;

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: THEME.borderLight },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: THEME.borderLight },
      right: { style: BorderStyle.SINGLE, size: 4, color: THEME.borderLight },
      left: { style: BorderStyle.SINGLE, size: 28, color: cfg.border },
    },
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: cfg.bg, color: "auto" },
            margins: { top: 100, bottom: 100, left: 170, right: 150 },
            children: [
              new Paragraph({
                spacing: { after: 50 },
                children: [
                  new TextRun({
                    text: `${cfg.icon}  ${title}`,
                    bold: true,
                    color: cfg.titleColor,
                    font: THEME.font,
                    size: 19,
                  }),
                ],
              }),
              ...String(callout.text || "")
                .split(/\r?\n/)
                .map((line, lIdx, arr) =>
                  new Paragraph({
                    spacing: { after: lIdx < arr.length - 1 ? 50 : 0, line: 260 },
                    children: parseRichText(line, { size: 18 }),
                  })
                ),
            ],
          }),
        ],
      }),
    ],
  });
}

function buildRoleMetaBar(roleMeta) {
  const items = [];
  if (roleMeta.roles) {
    items.push(
      new TextRun({ text: "Vai trò áp dụng: ", bold: true, color: THEME.roleText, font: THEME.font, size: 18 }),
      new TextRun({ text: roleMeta.roles, color: THEME.navyDark, font: THEME.font, size: 18 })
    );
  }
  if (roleMeta.scope) {
    if (items.length > 0) {
      items.push(new TextRun({ text: "   |   ", color: THEME.border, font: THEME.font, size: 18 }));
    }
    items.push(
      new TextRun({ text: "Phạm vi dữ liệu: ", bold: true, color: THEME.roleText, font: THEME.font, size: 18 }),
      new TextRun({ text: roleMeta.scope, color: THEME.navyDark, font: THEME.font, size: 18 })
    );
  }
  if (roleMeta.menuPath) {
    if (items.length > 0) {
      items.push(new TextRun({ text: "   |   ", color: THEME.border, font: THEME.font, size: 18 }));
    }
    items.push(
      new TextRun({ text: "Đường dẫn menu: ", bold: true, color: THEME.roleText, font: THEME.font, size: 18 }),
      new TextRun({ text: roleMeta.menuPath, color: THEME.navyDark, font: THEME.font, size: 18 })
    );
  }

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: "BFDBFE" },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: "BFDBFE" },
      right: { style: BorderStyle.SINGLE, size: 4, color: "BFDBFE" },
      left: { style: BorderStyle.SINGLE, size: 20, color: THEME.roleBorder },
    },
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: THEME.roleBg, color: "auto" },
            margins: { top: 75, bottom: 75, left: 140, right: 130 },
            children: [
              new Paragraph({
                spacing: { line: 255 },
                children: items,
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

function buildExpectedResultBox(text) {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 4, color: "A7F3D0" },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: "A7F3D0" },
      right: { style: BorderStyle.SINGLE, size: 4, color: "A7F3D0" },
      left: { style: BorderStyle.SINGLE, size: 22, color: THEME.successBorder },
    },
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: THEME.successBg, color: "auto" },
            margins: { top: 80, bottom: 80, left: 150, right: 130 },
            children: [
              new Paragraph({
                spacing: { line: 260 },
                children: [
                  new TextRun({
                    text: "✓ Kết quả mong đợi: ",
                    bold: true,
                    color: THEME.successTitle,
                    font: THEME.font,
                    size: 19,
                  }),
                  ...parseRichText(text, { size: 18 }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

function buildCoverPage(cover) {
  const metaRows = [
    ["Tên hệ thống", cover.systemName || "Operon Hub"],
    ["Phiên bản tài liệu", cover.version || "1.0"],
    ["Ngày ban hành", cover.releaseDate || new Date().toLocaleDateString("vi-VN")],
    ["Đơn vị biên soạn", cover.author || "Phòng Công nghệ Thông tin"],
    ["Đối tượng áp dụng", cover.audience || "Người dùng hệ thống"],
  ];
  if (cover.scopeSummary) {
    metaRows.push(["Phạm vi module", cover.scopeSummary]);
  }

  return [
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: NO_BORDERS,
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              shading: { type: ShadingType.CLEAR, fill: THEME.navyDark, color: "auto" },
              margins: { top: 220, bottom: 220, left: 280, right: 280 },
              children: [
                new Paragraph({
                  spacing: { after: 40 },
                  children: [
                    new TextRun({
                      text: (cover.brandTag || "OPERON HUB  •  TÀI LIỆU HƯỚNG DẪN CHÍNH THỨC").toUpperCase(),
                      bold: true,
                      color: "93C5FD",
                      font: THEME.font,
                      size: 19,
                    }),
                  ],
                }),
                new Paragraph({
                  children: [
                    new TextRun({
                      text: (cover.systemName || "HỆ THỐNG CỔNG VẬN HÀNH DOANH NGHIỆP OPERON HUB").toUpperCase(),
                      bold: true,
                      color: "FFFFFF",
                      font: THEME.font,
                      size: 26,
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    }),

    new Paragraph({ spacing: { before: 1200 } }),

    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { after: 180 },
      border: {
        left: { style: BorderStyle.SINGLE, size: 36, color: THEME.accent, space: 14 },
      },
      children: [
        new TextRun({
          text: (cover.title || "TÀI LIỆU HƯỚNG DẪN SỬ DỤNG").toUpperCase(),
          bold: true,
          color: THEME.primary,
          font: THEME.font,
          size: 50,
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { before: 120, after: 260, line: 300 },
      children: [
        new TextRun({
          text: cover.subtitle || "",
          color: THEME.text,
          font: THEME.font,
          size: 25,
        }),
      ],
    }),
    ...(cover.tagline
      ? [
          new Paragraph({
            alignment: AlignmentType.LEFT,
            spacing: { after: 950, line: 270 },
            children: [
              new TextRun({
                text: cover.tagline,
                italics: true,
                color: THEME.muted,
                font: THEME.font,
                size: 20,
              }),
            ],
          }),
        ]
      : [new Paragraph({ spacing: { after: 950 } })]),

    buildStyledTable(["Thông tin kiểm soát tài liệu", "Chi tiết"], metaRows, {
      colWidths: [32, 68],
      firstColBold: true,
      fontSize: 19,
    }),

    new Paragraph({ spacing: { before: 800 } }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      border: {
        top: { style: BorderStyle.SINGLE, size: 4, color: THEME.border },
      },
      spacing: { before: 120 },
      children: [
        new TextRun({
          text: cover.confidentialNote || "Tài liệu lưu hành nội bộ — Phục vụ vận hành và đào tạo người dùng cuối.",
          italics: true,
          color: THEME.muted,
          font: THEME.font,
          size: 18,
        }),
      ],
    }),
    new Paragraph({ children: [new PageBreak()] }),
  ];
}

function buildOverviewToc(sections = []) {
  const rows = [];
  for (const sec of sections) {
    rows.push([
      `**${sec.heading}**`,
      sec.tocNote || sec.roleMeta?.roles || "Tất cả người dùng",
    ]);
    for (const step of sec.steps || []) {
      rows.push([
        `    ▸  ${step.title}`,
        step.roles || "",
      ]);
    }
  }

  return [
    new Paragraph({
      spacing: { before: 80, after: 140 },
      border: {
        bottom: { style: BorderStyle.SINGLE, size: 12, color: THEME.primary, space: 6 },
      },
      children: [
        new TextRun({
          text: "MỤC LỤC TÀI LIỆU",
          bold: true,
          color: THEME.primary,
          font: THEME.font,
          size: 32,
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 140, line: 260 },
      children: [
        new TextRun({
          text: "Tra cứu nhanh theo từng module và vai trò công việc tương ứng. Trong Microsoft Word, bật bảng Điều hướng (View → Navigation Pane) để chuyển ngay tới bất kỳ mục nào.",
          italics: true,
          color: THEME.muted,
          font: THEME.font,
          size: 18,
        }),
      ],
    }),
    buildStyledTable(["Module / Mục hướng dẫn", "Vai trò áp dụng chính"], rows, {
      colWidths: [64, 36],
      fontSize: 17,
    }),
    new Paragraph({ children: [new PageBreak()] }),
  ];
}

function renderScreenshot(imageRelPath, caption, baseDir) {
  const imgPath = path.isAbsolute(imageRelPath)
    ? imageRelPath
    : path.resolve(baseDir, imageRelPath);

  if (!fs.existsSync(imgPath)) {
    console.warn(`[WARN] Không tìm thấy ảnh: ${imgPath}`);
    return { nodes: [], inserted: 0 };
  }

  const imgBuffer = fs.readFileSync(imgPath);
  const { width, height } = getPngDimensions(imgBuffer);
  const fitted = fitToPage(width, height, 555);
  const nodes = [];

  nodes.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: {
        top: { style: BorderStyle.SINGLE, size: 6, color: THEME.border },
        bottom: { style: BorderStyle.SINGLE, size: 6, color: THEME.border },
        left: { style: BorderStyle.SINGLE, size: 6, color: THEME.border },
        right: { style: BorderStyle.SINGLE, size: 6, color: THEME.border },
      },
      rows: [
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              shading: { type: ShadingType.CLEAR, fill: "F8FAFC", color: "auto" },
              margins: { top: 80, bottom: 80, left: 80, right: 80 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  keepNext: Boolean(caption),
                  children: [
                    new ImageRun({
                      data: imgBuffer,
                      type: "png",
                      transformation: fitted,
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    })
  );

  if (caption) {
    nodes.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 65, after: 140 },
        children: [
          new TextRun({
            text: caption,
            italics: true,
            color: THEME.muted,
            font: THEME.font,
            size: 17,
          }),
        ],
      })
    );
  } else {
    nodes.push(new Paragraph({ spacing: { after: 110 } }));
  }

  return { nodes, inserted: 1 };
}

async function main() {
  const inputPath = getArg("--input", "docs/user-guide/content.json");
  const outputPath = getArg("--output", "docs/user-guide/HDSD.docx");

  const raw = JSON.parse(fs.readFileSync(inputPath, "utf8"));
  const baseDir = path.dirname(path.resolve(inputPath));
  const children = [];
  let imageCount = 0;

  if (raw.cover) {
    children.push(...buildCoverPage(raw.cover));
  }

  if (raw.includeToc !== false && Array.isArray(raw.sections) && raw.sections.length >= 3) {
    children.push(...buildOverviewToc(raw.sections));
  }

  for (let sIdx = 0; sIdx < (raw.sections || []).length; sIdx++) {
    const section = raw.sections[sIdx];

    if (section.pageBreakBefore && sIdx > 0) {
      children.push(new Paragraph({ children: [new PageBreak()] }));
    }

    children.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        keepNext: true,
        spacing: { before: sIdx === 0 || section.pageBreakBefore ? 40 : 300, after: 120 },
        border: {
          bottom: { style: BorderStyle.SINGLE, size: 12, color: THEME.primary, space: 5 },
        },
        children: [
          new TextRun({
            text: section.heading,
            bold: true,
            color: THEME.primary,
            font: THEME.font,
            size: 29,
          }),
        ],
      })
    );

    if (section.roleMeta) {
      children.push(buildRoleMetaBar(section.roleMeta));
      children.push(new Paragraph({ spacing: { after: 100 } }));
    }

    if (section.description) {
      children.push(
        new Paragraph({
          spacing: { after: 120, line: 268 },
          children: parseRichText(section.description),
        })
      );
    }

    for (const para of section.paragraphs || []) {
      children.push(
        new Paragraph({
          spacing: { after: 100, line: 268 },
          children: parseRichText(para),
        })
      );
    }

    if (section.processFlow) {
      children.push(...buildProcessFlowBox(section.processFlow));
    }

    for (const flow of section.processFlows || []) {
      children.push(...buildProcessFlowBox(flow));
    }

    if (section.image) {
      const res = renderScreenshot(section.image, section.caption, baseDir);
      children.push(...res.nodes);
      imageCount += res.inserted;
    }

    if (section.table) {
      children.push(
        buildStyledTable(section.table.headers, section.table.rows, {
          colWidths: section.table.colWidths,
          firstColBold: Boolean(section.table.firstColBold),
          fontSize: section.table.fontSize || 18,
        })
      );
      children.push(new Paragraph({ spacing: { after: 130 } }));
    }

    for (const tbl of section.tables || []) {
      if (tbl.title) {
        children.push(
          new Paragraph({
            keepNext: true,
            spacing: { before: 120, after: 65 },
            children: [
              new TextRun({
                text: tbl.title,
                bold: true,
                color: THEME.secondary,
                font: THEME.font,
                size: 21,
              }),
            ],
          })
        );
      }
      children.push(
        buildStyledTable(tbl.headers, tbl.rows, {
          colWidths: tbl.colWidths,
          firstColBold: Boolean(tbl.firstColBold),
          fontSize: tbl.fontSize || 18,
        })
      );
      children.push(new Paragraph({ spacing: { after: 130 } }));
    }

    if (section.callout) {
      children.push(buildCalloutBox(section.callout));
      children.push(new Paragraph({ spacing: { after: 130 } }));
    }

    for (const step of section.steps || []) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 220, after: 75 },
          keepNext: true,
          children: [
            new TextRun({
              text: step.title,
              bold: true,
              color: THEME.secondary,
              font: THEME.font,
              size: 23,
            }),
          ],
        })
      );

      if (step.roles) {
        children.push(
          new Paragraph({
            keepNext: true,
            spacing: { after: 75 },
            children: [
              new TextRun({
                text: "Vai trò thực hiện: ",
                bold: true,
                color: THEME.roleText,
                font: THEME.font,
                size: 18,
              }),
              new TextRun({
                text: step.roles,
                italics: true,
                color: THEME.muted,
                font: THEME.font,
                size: 18,
              }),
            ],
          })
        );
      }

      if (step.summary) {
        children.push(
          new Paragraph({
            spacing: { after: 95, line: 265 },
            children: parseRichText(step.summary),
          })
        );
      }

      if (step.processFlow) {
        children.push(...buildProcessFlowBox(step.processFlow));
      }

      for (let dIdx = 0; dIdx < (step.details || []).length; dIdx++) {
        const line = step.details[dIdx];
        if (step.numbered) {
          children.push(
            new Paragraph({
              numbering: { reference: "step-numbering", level: 0 },
              spacing: { after: 70, line: 264 },
              children: parseRichText(line),
            })
          );
        } else {
          children.push(
            new Paragraph({
              bullet: { level: 0 },
              spacing: { after: 70, line: 264 },
              children: parseRichText(line),
            })
          );
        }
      }

      if (step.fieldTable) {
        children.push(new Paragraph({ spacing: { before: 55 } }));
        children.push(
          buildStyledTable(step.fieldTable.headers, step.fieldTable.rows, {
            colWidths: step.fieldTable.colWidths,
            firstColBold: step.fieldTable.firstColBold !== false,
            fontSize: step.fieldTable.fontSize || 18,
          })
        );
        children.push(new Paragraph({ spacing: { after: 110 } }));
      }

      for (const tbl of step.tables || []) {
        if (tbl.title) {
          children.push(
            new Paragraph({
              keepNext: true,
              spacing: { before: 100, after: 60 },
              children: [
                new TextRun({
                  text: tbl.title,
                  bold: true,
                  color: THEME.primary,
                  font: THEME.font,
                  size: 20,
                }),
              ],
            })
          );
        }
        children.push(
          buildStyledTable(tbl.headers, tbl.rows, {
            colWidths: tbl.colWidths,
            firstColBold: tbl.firstColBold !== false,
            fontSize: tbl.fontSize || 18,
          })
        );
        children.push(new Paragraph({ spacing: { after: 110 } }));
      }

      if (step.image) {
        const res = renderScreenshot(step.image, step.caption, baseDir);
        children.push(...res.nodes);
        imageCount += res.inserted;
      }

      if (step.expectedResult) {
        children.push(buildExpectedResultBox(step.expectedResult));
        children.push(new Paragraph({ spacing: { after: 110 } }));
      }

      if (step.callout) {
        children.push(buildCalloutBox(step.callout));
        children.push(new Paragraph({ spacing: { after: 120 } }));
      }
    }
  }

  const doc = new Document({
    creator: raw.cover?.author || "Operon Hub",
    title: raw.cover?.title || "Hướng dẫn sử dụng",
    numbering: {
      config: [
        {
          reference: "step-numbering",
          levels: [
            {
              level: 0,
              format: LevelFormat.DECIMAL,
              text: "Bước %1.",
              alignment: AlignmentType.LEFT,
              style: {
                paragraph: {
                  indent: { left: 520, hanging: 520 },
                },
                run: {
                  bold: true,
                  color: THEME.primary,
                  font: THEME.font,
                  size: 19,
                },
              },
            },
          ],
        },
      ],
    },
    styles: {
      default: {
        document: {
          run: {
            font: THEME.font,
            size: 20,
            color: THEME.text,
          },
        },
      },
    },
    sections: [
      {
        properties: {
          titlePage: true,
          page: {
            size: {
              width: A4_PAGE.width,
              height: A4_PAGE.height,
            },
            margin: A4_PAGE.margin,
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                border: {
                  bottom: { style: BorderStyle.SINGLE, size: 6, color: THEME.border, space: 4 },
                },
                children: [
                  new TextRun({
                    text: raw.headerText || raw.cover?.subtitle || "Tài liệu Hướng dẫn Sử dụng",
                    color: THEME.muted,
                    font: THEME.font,
                    size: 17,
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                borders: {
                  top: { style: BorderStyle.SINGLE, size: 6, color: THEME.border },
                  bottom: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
                  left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
                  right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
                  insideHorizontal: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
                  insideVertical: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
                },
                rows: [
                  new TableRow({
                    children: [
                      new TableCell({
                        width: { size: 70, type: WidthType.PERCENTAGE },
                        margins: { top: 60, bottom: 0, left: 0, right: 0 },
                        children: [
                          new Paragraph({
                            alignment: AlignmentType.LEFT,
                            children: [
                              new TextRun({
                                text: raw.footerText || "Operon Hub — Tài liệu lưu hành nội bộ",
                                color: THEME.muted,
                                font: THEME.font,
                                size: 17,
                              }),
                            ],
                          }),
                        ],
                      }),
                      new TableCell({
                        width: { size: 30, type: WidthType.PERCENTAGE },
                        margins: { top: 60, bottom: 0, left: 0, right: 0 },
                        children: [
                          new Paragraph({
                            alignment: AlignmentType.RIGHT,
                            children: [
                              new TextRun({
                                text: "Trang ",
                                color: THEME.muted,
                                font: THEME.font,
                                size: 17,
                              }),
                              new TextRun({
                                children: [PageNumber.CURRENT],
                                bold: true,
                                color: THEME.primary,
                                font: THEME.font,
                                size: 17,
                              }),
                              new TextRun({
                                text: " / ",
                                color: THEME.muted,
                                font: THEME.font,
                                size: 17,
                              }),
                              new TextRun({
                                children: [PageNumber.TOTAL_PAGES],
                                color: THEME.muted,
                                font: THEME.font,
                                size: 17,
                              }),
                            ],
                          }),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  fs.mkdirSync(path.dirname(path.resolve(outputPath)), { recursive: true });
  const buffer = await Packer.toBuffer(doc);
  fs.writeFileSync(outputPath, buffer);
  console.log(`[DONE] Đã xuất file Word định dạng chuẩn A4: ${outputPath} (đã chèn ${imageCount} ảnh)`);
}

main().catch((err) => {
  console.error("[ERROR]", err);
  process.exit(1);
});
