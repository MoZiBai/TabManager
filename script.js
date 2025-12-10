document.addEventListener('DOMContentLoaded', () => {
  const groupListEl = document.getElementById('groupList');
  const searchInput = document.getElementById('searchInput');
  const groupCountEl = document.getElementById('groupCount');
  
  const saveAllBtn = document.getElementById('saveAllBtn');
  const saveCurrentBtn = document.getElementById('saveCurrentBtn');
  const createGroupBtn = document.getElementById('createGroupBtn');
  
  const modalOverlay = document.getElementById('modalOverlay');
  const groupSelect = document.getElementById('groupSelect');
  const modalConfirm = document.getElementById('modalConfirm');
  const modalCancel = document.getElementById('modalCancel');

  let tabToSave = null;
  let dragSrcIndex = null;
  
  // 【核心修复】状态保持：用于存储当前展开的分组ID
  const expandedGroupIds = new Set(); 

  // 初始化加载
  loadGroups();

  // ============================
  // 按钮事件
  // ============================
  saveAllBtn.addEventListener('click', async () => {
    const tabs = await chrome.tabs.query({ currentWindow: true });
    const newGroup = {
      id: Date.now(),
      name: new Date().toLocaleString(),
      isPinned: false,
      tabs: formatTabs(tabs)
    };
    saveAndReload(newGroup, 'unshift');
  });

  saveCurrentBtn.addEventListener('click', async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    tabToSave = formatTabs([tab])[0];

    chrome.storage.local.get(['savedGroups'], (result) => {
      const groups = result.savedGroups || [];
      if (groups.length === 0) {
        alert("请先新建一个分组。");
        return;
      }
      groupSelect.innerHTML = '';
      groups.forEach(g => {
        const option = document.createElement('option');
        option.value = g.id;
        option.innerText = g.name;
        groupSelect.appendChild(option);
      });
      modalOverlay.classList.remove('hidden');
    });
  });

  createGroupBtn.addEventListener('click', () => {
    const newGroup = {
      id: Date.now(),
      name: "新分组 " + new Date().toLocaleTimeString(),
      isPinned: false,
      tabs: []
    };
    // 新建分组自动展开，优化体验
    expandedGroupIds.add(newGroup.id);
    saveAndReload(newGroup, 'unshift');
  });

  modalCancel.addEventListener('click', () => { modalOverlay.classList.add('hidden'); });
  modalConfirm.addEventListener('click', () => {
    const selectedGroupId = parseInt(groupSelect.value);
    if (!selectedGroupId || !tabToSave) return;
    
    // 保存时自动展开目标分组，让用户看到效果
    expandedGroupIds.add(selectedGroupId);
    
    updateGroupData(selectedGroupId, (group) => {
      group.tabs.push(tabToSave);
    });
    modalOverlay.classList.add('hidden');
  });

  // ============================
  // 搜索逻辑
  // ============================
  searchInput.addEventListener('input', (e) => {
    const text = e.target.value.toLowerCase();
    const allGroups = document.querySelectorAll('.group-item');
    
    allGroups.forEach(groupEl => {
      const groupName = groupEl.querySelector('.group-name').innerText.toLowerCase();
      const tabItems = groupEl.querySelectorAll('.tab-item');
      let hasVisibleTab = false;

      tabItems.forEach(tabEl => {
        const title = tabEl.querySelector('.tab-title').innerText.toLowerCase();
        const isMatch = title.includes(text);
        if (text !== '' && isMatch) {
            tabEl.style.display = 'flex';
            tabEl.style.backgroundColor = '#fff7e6'; 
            hasVisibleTab = true;
        } else if (text !== '' && !isMatch) {
            tabEl.style.display = 'none';
        } else {
            tabEl.style.display = 'flex';
            tabEl.style.backgroundColor = ''; 
        }
      });

      if (groupName.includes(text) || hasVisibleTab || text === '') {
        groupEl.style.display = 'block';
        if (text !== '') {
            groupEl.querySelector('.tab-list').classList.add('show');
            groupEl.querySelector('.expand-icon').classList.add('expanded');
        } else {
            // 搜索被清空时，恢复到之前的用户手动展开状态
            // 需要找到这个DOM对应的groupId，这里稍微复杂，但因为loadGroups会重绘
            // 简单处理：搜索清空时，其实用户往往希望恢复原状，或者直接重新loadGroups
            // 这里为了简单，我们不做特殊处理，让其保持搜索时的展开状态，或者重载
             const groupId = parseInt(groupEl.dataset.id);
             if(!expandedGroupIds.has(groupId)) {
                 groupEl.querySelector('.tab-list').classList.remove('show');
                 groupEl.querySelector('.expand-icon').classList.remove('expanded');
             }
        }
      } else {
        groupEl.style.display = 'none';
      }
    });
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.menu-container')) {
      document.querySelectorAll('.menu-dropdown').forEach(el => el.classList.remove('show'));
    }
  });

  // ============================
  // 渲染与数据操作
  // ============================

  function loadGroups() {
    chrome.storage.local.get(['savedGroups'], (result) => {
      let groups = result.savedGroups || [];
      // 排序
      groups.sort((a, b) => (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0));
      groupCountEl.innerText = groups.length;
      renderList(groups);
    });
  }

  function renderList(groups) {
    groupListEl.innerHTML = '';

    groups.forEach((group, index) => {
      const groupItem = document.createElement('div');
      groupItem.className = 'group-item';
      groupItem.draggable = true;
      groupItem.dataset.index = index;
      groupItem.dataset.id = group.id; // 绑定ID方便查找

      // 拖拽事件
      groupItem.addEventListener('dragstart', handleDragStart);
      groupItem.addEventListener('dragover', handleDragOver);
      groupItem.addEventListener('dragenter', handleDragEnter);
      groupItem.addEventListener('dragleave', handleDragLeave);
      groupItem.addEventListener('drop', handleDrop);
      groupItem.addEventListener('dragend', handleDragEnd);

      // --- 头部 ---
      const header = document.createElement('div');
      header.className = 'group-header';

      // 1. 展开按钮
      const expandBtn = document.createElement('div');
      expandBtn.className = 'icon-btn expand-icon';
      expandBtn.innerHTML = '›';
      
      // 【核心修复】检查该组是否在展开列表中
      if (expandedGroupIds.has(group.id)) {
        expandBtn.classList.add('expanded');
      }

      expandBtn.onclick = (e) => {
        e.stopPropagation();
        toggleGroup(group.id, groupItem, expandBtn);
      };

      // 2. 名称
      const nameSpan = document.createElement('span');
      nameSpan.className = 'group-name';
      nameSpan.contentEditable = true;
      nameSpan.innerHTML = group.isPinned ? '📌 ' + group.name : group.name;
      
      nameSpan.onclick = (e) => e.stopPropagation();
      nameSpan.onfocus = () => { if(group.isPinned) nameSpan.innerText = group.name; };
      nameSpan.onblur = () => { updateGroupName(group.id, nameSpan.innerText); };
      nameSpan.onkeydown = (e) => { if(e.key==='Enter') { e.preventDefault(); nameSpan.blur(); }};

      // 3. 空白区
      const spacer = document.createElement('div');
      spacer.className = 'click-spacer';
      header.onclick = () => {
        if(group.tabs.length > 0) chrome.windows.create({ url: group.tabs.map(t => t.url) });
      };

      // 4. 三点菜单
      const menuContainer = document.createElement('div');
      menuContainer.className = 'menu-container';
      
      const dotsBtn = document.createElement('div');
      dotsBtn.className = 'menu-dots';
      dotsBtn.innerHTML = '⋮';
      
      const dropdown = document.createElement('div');
      dropdown.className = 'menu-dropdown';
      
      // 生成菜单项函数
      const createMenuItem = (icon, text, onClick, isDanger = false) => {
        const item = document.createElement('div');
        item.className = `menu-item ${isDanger ? 'danger' : ''}`;
        // 使用 span 包裹图标和文字，配合 flex 布局
        item.innerHTML = `<span class="menu-icon-span">${icon}</span><span>${text}</span>`;
        item.onclick = (e) => {
            e.stopPropagation();
            dropdown.classList.remove('show'); // 点击后立即关闭菜单
            onClick();
        };
        return item;
      };

      // 菜单项：置顶
      const pinText = group.isPinned ? '取消置顶' : '分组置顶';
      // 使用实心图钉和空心图钉区分，或者统一用图钉
      const pinIcon = '📌'; 
      dropdown.appendChild(createMenuItem(pinIcon, pinText, () => {
        togglePin(group.id, !group.isPinned);
      }));

      // 菜单项：删除
      dropdown.appendChild(createMenuItem('🗑️', '删除分组', () => {
        deleteGroup(group.id);
      }, true));

      menuContainer.appendChild(dotsBtn);
      menuContainer.appendChild(dropdown);

      dotsBtn.onclick = (e) => {
        e.stopPropagation();
        document.querySelectorAll('.menu-dropdown').forEach(el => {
            if(el !== dropdown) el.classList.remove('show');
        });
        dropdown.classList.toggle('show');
      };

      header.appendChild(expandBtn);
      header.appendChild(nameSpan);
      header.appendChild(spacer);
      header.appendChild(menuContainer);

      // --- 标签列表 ---
      const tabListDiv = document.createElement('div');
      tabListDiv.className = 'tab-list';
      
      // 【核心修复】检查展开状态
      if (expandedGroupIds.has(group.id)) {
        tabListDiv.classList.add('show');
      }

      group.tabs.forEach((tab, tabIndex) => {
        const tabItem = document.createElement('div');
        tabItem.className = 'tab-item';
        
        const icon = document.createElement('img');
        icon.className = 'tab-icon';
        icon.src = tab.favIconUrl || '';

        const title = document.createElement('div');
        title.className = 'tab-title';
        title.innerText = tab.title;

        const deleteTabBtn = document.createElement('div');
        deleteTabBtn.className = 'icon-btn delete-tab tab-delete-wrap';
        deleteTabBtn.innerHTML = '×';
        deleteTabBtn.title = "删除此标签";
        deleteTabBtn.onclick = (e) => {
            e.stopPropagation();
            deleteTab(group.id, tabIndex);
        };

        tabItem.onclick = () => { chrome.tabs.update(undefined, { url: tab.url }); };

        tabItem.appendChild(icon);
        tabItem.appendChild(title);
        tabItem.appendChild(deleteTabBtn);
        tabListDiv.appendChild(tabItem);
      });

      groupItem.appendChild(header);
      groupItem.appendChild(tabListDiv);
      groupListEl.appendChild(groupItem);
    });
  }

  // ============================
  // 拖拽逻辑
  // ============================
  function handleDragStart(e) {
    this.classList.add('dragging');
    dragSrcIndex = Number(this.dataset.index);
    e.dataTransfer.effectAllowed = 'move';
  }
  function handleDragOver(e) {
    if (e.preventDefault) e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    return false;
  }
  function handleDragEnter(e) { this.style.borderTop = "2px solid #4CAF50"; }
  function handleDragLeave(e) { this.style.borderTop = "2px solid transparent"; }
  function handleDrop(e) {
    e.stopPropagation();
    this.style.borderTop = "2px solid transparent";
    const dragDestIndex = Number(this.dataset.index);
    if (dragSrcIndex !== dragDestIndex) reorderGroups(dragSrcIndex, dragDestIndex);
    return false;
  }
  function handleDragEnd(e) {
    this.classList.remove('dragging');
    document.querySelectorAll('.group-item').forEach(item => item.style.borderTop = "2px solid transparent");
  }

  function reorderGroups(fromIndex, toIndex) {
    chrome.storage.local.get(['savedGroups'], (result) => {
      let groups = result.savedGroups || [];
      // 模拟当前视图排序（置顶优先）
      groups.sort((a, b) => (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0));
      const itemToMove = groups.splice(fromIndex, 1)[0];
      groups.splice(toIndex, 0, itemToMove);
      chrome.storage.local.set({ savedGroups: groups }, () => loadGroups());
    });
  }

  // ============================
  // 辅助函数
  // ============================
  function formatTabs(chromeTabs) {
    return chromeTabs.map(tab => ({
      title: tab.title,
      url: tab.url,
      favIconUrl: tab.favIconUrl || 'icon.png'
    }));
  }

  function saveAndReload(newGroupData, method) {
    chrome.storage.local.get(['savedGroups'], (result) => {
      const groups = result.savedGroups || [];
      if (method === 'unshift') groups.unshift(newGroupData);
      else groups.push(newGroupData);
      chrome.storage.local.set({ savedGroups: groups }, () => loadGroups());
    });
  }

  function updateGroupData(id, callback) {
    chrome.storage.local.get(['savedGroups'], (result) => {
      const groups = result.savedGroups || [];
      const group = groups.find(g => g.id === id);
      if (group) {
        callback(group);
        chrome.storage.local.set({ savedGroups: groups }, () => loadGroups());
      }
    });
  }

  function updateGroupName(id, newName) {
    const cleanName = newName.replace('📌 ', ''); // 防止复制到了emoji
    updateGroupData(id, (g) => { g.name = cleanName; });
  }

  function togglePin(id, status) {
    updateGroupData(id, (g) => { g.isPinned = status; });
  }

  function deleteGroup(id) {
    if(confirm("确定要删除这个分组吗？")) {
      // 删除前从展开集合中移除，防止内存泄漏（虽然Set存数字没关系）
      expandedGroupIds.delete(id);
      chrome.storage.local.get(['savedGroups'], (result) => {
        const groups = (result.savedGroups || []).filter(g => g.id !== id);
        chrome.storage.local.set({ savedGroups: groups }, () => loadGroups());
      });
    }
  }

  function deleteTab(groupId, tabIndex) {
    updateGroupData(groupId, (group) => {
        group.tabs.splice(tabIndex, 1);
        // 如果删光了标签，是否删除分组？这里目前保留空分组
    });
  }

  // 【核心修复】切换分组状态
  function toggleGroup(groupId, groupEl, btnEl) {
    const list = groupEl.querySelector('.tab-list');
    const isNowOpen = list.classList.toggle('show');
    btnEl.classList.toggle('expanded');
    
    // 更新全局状态集合
    if (isNowOpen) {
        expandedGroupIds.add(groupId);
    } else {
        expandedGroupIds.delete(groupId);
    }
  }
});