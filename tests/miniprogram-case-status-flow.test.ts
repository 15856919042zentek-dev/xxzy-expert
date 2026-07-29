import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

type PageDefinition = {
  data: {
    filters?: Array<{ key: string; text: string }>;
  };
  onShow?: () => void;
  openAction?: (event: WechatMiniprogram.BaseEvent) => void;
};

const pages: PageDefinition[] = [];
let listPage: PageDefinition;
let detailPage: PageDefinition;
let workbenchPage: PageDefinition;
let navigateToSpy: ReturnType<typeof vi.fn>;

beforeAll(async () => {
  (globalThis as typeof globalThis & { Page: (page: PageDefinition) => void }).Page = (page) => pages.push(page);
  await import("../miniprogram/pages/cases/list/index");
  await import("../miniprogram/pages/cases/detail/index");
  await import("../miniprogram/pages/workbench/index");
  [listPage, detailPage, workbenchPage] = pages;
});

beforeEach(() => {
  navigateToSpy = vi.fn();
  (globalThis as typeof globalThis & { wx: { navigateTo: typeof navigateToSpy } }).wx = {
    navigateTo: navigateToSpy
  };
});

describe("mini-program case status flow", () => {
  it("offers a dedicated needs-more-info filter in the consultation tab", () => {
    expect(listPage.data.filters).toContainEqual({ key: "needs_more_info", text: "待医生补资料" });
  });

  it("does not route a needs-more-info case to another expert action", () => {
    listPage.openAction?.({
      currentTarget: { dataset: { id: "case-needs-more-info", status: "needs_more_info" } }
    } as unknown as WechatMiniprogram.BaseEvent);

    expect(navigateToSpy).not.toHaveBeenCalled();
  });

  it("refreshes case detail after returning from a pre-review action", () => {
    const loadCase = vi.fn();
    const pageContext = {
      data: { id: "case-needs-more-info" },
      loadCase
    };

    expect(detailPage.onShow).toBeTypeOf("function");
    detailPage.onShow?.call(pageContext);

    expect(loadCase).toHaveBeenCalledWith("case-needs-more-info");
  });

  it("refreshes the workbench after the expert returns to its tab", () => {
    const loadWorkbench = vi.fn();
    const pageContext = {
      data: { loading: false },
      loadWorkbench
    };

    expect(workbenchPage.onShow).toBeTypeOf("function");
    workbenchPage.onShow?.call(pageContext);

    expect(loadWorkbench).toHaveBeenCalledOnce();
  });
});
